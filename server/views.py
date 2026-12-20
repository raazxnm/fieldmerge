import json
import mimetypes
import uuid

from django.conf import settings
from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.http import FileResponse, Http404, HttpResponse, JsonResponse
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

STATUSES = {"open", "fixed", "still_broken"}
MAX_EVENTS = 1000

def projection(events):
    # Heads are mutually consistent until a report contradicts a head it did
    # not see. Conflict remains active until an explicit versioned resolution.
    heads, conflicts, status = [], [], "open"
    for event in events:
        if event.kind == "resolution":
            heads, conflicts, status = [event], [], event.status
        elif conflicts:
            conflicts.append(event)
        else:
            unseen = [e for e in heads if e.version > event.base_version]
            opposing = [e for e in unseen if e.status != event.status]
            if opposing:
                conflicts, status = opposing + [event], "needs_review"
            else:
                heads, status = unseen + [event], event.status
    return status, [str(e.event_id) for e in conflicts]

def serialize_event(e):
    return {
        "id": str(e.event_id), "actor": e.actor, "kind": e.kind,
        "status": e.status, "note": e.note, "baseVersion": e.base_version,
        "version": e.version,
    }

def serialize(ticket, events):
    status, conflict_ids = projection(events)
    return {
        "id": ticket.pk, "title": ticket.title, "location": ticket.location,
        "description": ticket.description,
        # Derive from this event snapshot if a concurrent writer updates the row.
        "version": events[-1].version if events else 0,
        "status": status, "events": [serialize_event(e) for e in events],
        "conflictIds": conflict_ids,
    }

def error(code, message, http, ticket=None):
    body = {"error": code, "message": message}
    if ticket is not None:
        body["ticket"] = ticket
    return JsonResponse(body, status=http)

@ensure_csrf_cookie
@require_GET
def tickets(request):
    # One prefetch, ordered per ticket and serialized from its event snapshot.
    from .models import Ticket
    result = [
        serialize(t, list(t.events.all()))
        for t in Ticket.objects.prefetch_related("events").order_by("id")
    ]
    response = JsonResponse({"tickets": result})
    response["Cache-Control"] = "no-store"
    return response

def bad_pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError
        result[key] = value
    return result

def validated(request):
    if request.content_type != "application/json":
        raise ValueError("Send an application/json body.")
    try:
        data = json.loads(request.body, object_pairs_hook=bad_pairs)
    except (ValueError, RequestDataTooBig):
        raise ValueError("Send a valid JSON object within 16 KB.") from None
    if type(data) is not dict or set(data) != {"id", "actor", "kind", "status", "note", "baseVersion"}:
        raise ValueError("Expected exactly id, actor, kind, status, note, baseVersion.")
    if not isinstance(data["id"], str):
        raise ValueError("id must be a canonical UUID string.")
    try:
        event_id = uuid.UUID(data["id"])
    except ValueError:
        raise ValueError("id must be a canonical UUID string.") from None
    if str(event_id) != data["id"]:
        raise ValueError("id must be a lowercase UUID string.")
    actor, kind, status, note, bv = [data[k] for k in ("actor", "kind", "status", "note", "baseVersion")]
    for key, value, limit in [("actor", actor, 64), ("note", note, 500)]:
        if (type(value) is not str or len(value) > limit or
            (key == "actor" and not value.strip()) or
            any(ord(c) == 0 or 0xD800 <= ord(c) <= 0xDFFF for c in value)):
            raise ValueError(f"{key} is invalid (maximum {limit} characters).")
    if kind not in ("report", "resolution") or not isinstance(status, str) or status not in STATUSES:
        raise ValueError("Invalid event kind or status.")
    if not note.strip():
        raise ValueError("A report or resolution needs an observation note.")
    if type(bv) is not int or not 0 <= bv <= MAX_EVENTS:
        raise ValueError("baseVersion must be a nonnegative integer within the demo capacity.")
    return event_id, actor, kind, status, note, bv

@require_POST
def add_event(request, ticket_id):
    from .models import Ticket, Event
    try:
        event_id, actor, kind, status, note, bv = validated(request)
    except ValueError as exc:
        return error("invalid_event", str(exc), 400)
    with transaction.atomic():
        try:
            ticket = Ticket.objects.select_for_update().get(pk=ticket_id)
        except Ticket.DoesNotExist:
            return error("ticket_not_found", "Ticket not found.", 404)
        events = list(ticket.events.all())
        previous = next((e for e in events if e.event_id == event_id), None)
        if previous:
            if (actor, kind, status, note, bv) != (
                previous.actor, previous.kind, previous.status,
                previous.note, previous.base_version,
            ):
                return error("idempotency_mismatch", "This ID already has a different payload.",
                             409, serialize(ticket, events))
            return JsonResponse({"ticket": serialize(ticket, events), "duplicate": True})
        if bv > ticket.version:
            return error("future_version", "Refresh before sending this event.",
                         409, serialize(ticket, events))
        if kind == "resolution":
            if bv != ticket.version:
                return error("stale_resolution", "The ticket changed. Refresh and review the latest evidence.",
                             409, serialize(ticket, events))
            if projection(events)[0] != "needs_review":
                return error("no_active_conflict", "There is no active conflict to resolve.",
                             409, serialize(ticket, events))
        if ticket.version >= MAX_EVENTS:
            return error("demo_capacity", "This demo ticket has reached its event limit.", 429)
        ticket.version += 1
        event = Event.objects.create(ticket=ticket, event_id=event_id, actor=actor,
                                     kind=kind, status=status, note=note,
                                     base_version=bv, version=ticket.version)
        ticket.save(update_fields=["version"])
        return JsonResponse({"ticket": serialize(ticket, events+[event]), "duplicate": False}, status=201)

@require_GET
def health(request):
    return JsonResponse({"status": "ok"})

def dist_file(relative, cache):
    path = (settings.DIST / relative).resolve()
    if not path.is_relative_to(settings.DIST.resolve()) or not path.is_file():
        raise Http404
    file = FileResponse(path.open("rb"), content_type=mimetypes.guess_type(path.name)[0])
    file["Cache-Control"] = cache
    return file

@ensure_csrf_cookie
@require_GET
def index(request):
    try:
        return dist_file("index.html", "no-store")
    except Http404:
        return HttpResponse("Frontend not built. Run npm ci and npm run build inside frontend/.", status=503)

@require_GET
def assets(request, name):
    if "/" in name or name in (".", "..") or name.endswith(".map"):
        raise Http404
    return dist_file("assets/" + name, "public, max-age=31536000, immutable")

@require_GET
def pwa(request, name):
    return dist_file(name, "no-cache")
