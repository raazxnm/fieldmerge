"""Fictional tabletop recovery planning, independent of ticket sync."""
import json
from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.http import JsonResponse
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST
from .models import ContinuityCommit
from .views import bad_pairs

SCENARIO = {
    "id": "campus-av-outage-r1",
    "title": "Shared AV outage",
    "description": "Fictional tabletop exercise: an AV outage displaces two parallel classes. Distances are estimated fixture data, not measured routes. Confirmation records a demo decision only.",
    "slot": "Tomorrow · 10:00–11:00 (fictional)",
    "ticketIds": ["fm-av-201"],
    "sessions": [
        {"id": "design", "title": "Design workshop", "size": 25, "equipment": ["projector"], "stepFree": True},
        {"id": "systems", "title": "Systems lecture", "size": 70, "equipment": ["projector", "microphone"], "stepFree": True},
    ],
    "rooms": [
        {"id": "hall", "name": "Central Hall", "capacity": 90, "equipment": ["projector", "microphone"], "stepFree": True, "available": True},
        {"id": "studio", "name": "Design Studio", "capacity": 35, "equipment": ["projector"], "stepFree": True, "available": True},
        {"id": "loft", "name": "East Loft", "capacity": 100, "equipment": ["projector", "microphone"], "stepFree": False, "available": True},
        {"id": "annex", "name": "AV Annex", "capacity": 100, "equipment": ["projector", "microphone"], "stepFree": True, "available": False},
        {"id": "seminar", "name": "Seminar Room", "capacity": 24, "equipment": ["whiteboard"], "stepFree": True, "available": True},
    ],
    "distances": {
        "design": {"hall": 60, "studio": 155, "loft": 80, "annex": 45, "seminar": 95},
        "systems": {"hall": 85, "studio": 170, "loft": 65, "annex": 55, "seminar": 100},
    },
}


def evaluate(scenario):
    sessions = scenario["sessions"]
    matrix = []
    for session in sessions:
        for room in scenario["rooms"]:
            reasons = []
            if not room["available"]:
                reasons.append("Unavailable: room closed for this slot.")
            if room["capacity"] < session["size"]:
                reasons.append(f"Capacity: {room['capacity']} seats, {session['size']} required.")
            missing = sorted(set(session["equipment"]) - set(room["equipment"]))
            if missing:
                reasons.append("Missing equipment: " + ", ".join(missing) + ".")
            if session["stepFree"] and not room["stepFree"]:
                reasons.append("Step-free access required but not available.")
            matrix.append({
                "sessionId": session["id"], "roomId": room["id"],
                "distanceMetres": scenario["distances"][session["id"]][room["id"]],
                "eligible": not reasons, "reasons": reasons,
            })
    eligible = {s["id"]: [m for m in matrix if m["sessionId"] == s["id"] and m["eligible"]] for s in sessions}

    def assignment(row):
        return {k: row[k] for k in ("sessionId", "roomId", "distanceMetres")}

    def pack(key, rows):
        seen = {r["sessionId"] for r in rows}
        return {
            "id": f"{scenario['id']}-{key}",
            "assignments": [assignment(r) for r in rows],
            "unassignedSessionIds": [s["id"] for s in sessions if s["id"] not in seen],
            "accommodated": len(rows),
            "totalDistanceMetres": sum(r["distanceMetres"] for r in rows),
        }

    nearest, used = [], set()
    for session in sessions:
        options = [r for r in eligible[session["id"]] if r["roomId"] not in used]
        if options:
            winner = min(options, key=lambda r: (r["distanceMetres"], r["roomId"]))
            nearest.append(winner)
            used.add(winner["roomId"])

    # Exhaustive only for this deliberately tiny bounded fixture. Include the
    # unassigned option so infeasible schedules still produce the best partial plan.
    def walk(index, used, rows):
        if index == len(sessions):
            yield rows
        else:
            yield from walk(index + 1, used, rows)
            for room in eligible[sessions[index]["id"]]:
                if room["roomId"] not in used:
                    yield from walk(index + 1, used | {room["roomId"]}, rows + [room])

    def rank(rows):
        return (-len(rows), sum(r["distanceMetres"] for r in rows),
                tuple((r["sessionId"], r["roomId"]) for r in rows))

    best = min(walk(0, set(), []), key=rank)
    return matrix, {"greedy": pack("greedy", nearest), "optimized": pack("optimized", best)}


def response(body, status=200):
    result = JsonResponse(body, status=status)
    result["Cache-Control"] = "no-store"
    return result


@ensure_csrf_cookie
@require_GET
def continuity(request):
    matrix, plans = evaluate(SCENARIO)
    state = ContinuityCommit.objects.filter(pk=SCENARIO["id"]).first()
    return response({
        "scenario": {k: v for k, v in SCENARIO.items() if k != "distances"},
        "matrix": matrix, "plans": plans,
        "version": state.version if state else 0,
        "committedPlan": state.plan if state else None,
    })


@require_POST
def confirm(request):
    try:
        if request.content_type != "application/json":
            raise ValueError
        body = json.loads(request.body, object_pairs_hook=bad_pairs)
        if (type(body) is not dict or set(body) != {"version", "planId"} or
            type(body["version"]) is not int or not 0 <= body["version"] <= 2**31 - 1 or
            type(body["planId"]) is not str or not 1 <= len(body["planId"]) <= 100):
            raise ValueError
    except (ValueError, RequestDataTooBig):
        return response({"error": "invalid_plan", "message": "Send version and planId as JSON."}, 400)
    _, plans = evaluate(SCENARIO)
    plan = next((p for p in plans.values() if p["id"] == body["planId"]), None)
    if plan is None or not plan["assignments"]:
        return response({"error": "unknown_plan", "message": "Select an available server-generated plan."}, 400)

    with transaction.atomic():
        state, _ = ContinuityCommit.objects.select_for_update().get_or_create(pk=SCENARIO["id"])
        current = {"version": state.version, "committedPlan": state.plan}
        if state.plan and state.plan["id"] == plan["id"]:
            return response({**current, "duplicate": True})
        if body["version"] != state.version:
            return response({**current, "duplicate": False, "error": "stale_version",
                             "message": "Another dispatcher already changed the demo plan. Refresh."}, 409)
        if state.plan is not None:
            return response({**current, "duplicate": False, "error": "already_committed",
                             "message": "This tabletop decision is already committed."}, 409)
        state.plan = plan
        state.version += 1
        state.save(update_fields=["plan", "version"])
        return response({"version": state.version, "committedPlan": plan, "duplicate": False})
