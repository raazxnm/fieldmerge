import json
from copy import deepcopy
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from django.db import connections
from django.test import Client, TransactionTestCase
from .continuity import SCENARIO, evaluate
from .models import ContinuityCommit

GET = "/api/continuity/"
POST = "/api/continuity/confirm/"

def send(client, plan, version=0, token=None):
    headers = {} if token is None else {"HTTP_X_CSRFTOKEN": token}
    return client.post(POST, json.dumps({"version": version, "planId": plan}),
                       content_type="application/json", **headers)


class ContinuityTests(TransactionTestCase):
    def setUp(self):
        self.client = Client()
        self.initial = self.client.get(GET).json()
        self.best = self.initial["plans"]["optimized"]["id"]
        self.greedy = self.initial["plans"]["greedy"]["id"]

    def test_demonstration_and_reasons(self):
        initial = self.initial
        self.assertEqual(initial["version"], 0)
        self.assertIsNone(initial["committedPlan"])
        self.assertEqual(initial["plans"]["greedy"]["accommodated"], 1)
        best = initial["plans"]["optimized"]
        self.assertEqual(best["accommodated"], 2)
        self.assertEqual(best["totalDistanceMetres"], 240)
        self.assertEqual([(a["sessionId"], a["roomId"]) for a in best["assignments"]],
                         [("design", "studio"), ("systems", "hall")])
        reasons = {r["roomId"]: " ".join(r["reasons"]) for r in initial["matrix"]
                   if r["sessionId"] == "systems"}
        self.assertIn("Unavailable", reasons["annex"])
        self.assertIn("Step-free", reasons["loft"])
        self.assertIn("Capacity", reasons["studio"])
        self.assertIn("Missing equipment: microphone", reasons["studio"])

    def test_no_eligible_candidate(self):
        scenario = deepcopy(SCENARIO)
        for room in scenario["rooms"]:
            room["available"] = False
        matrix, plans = evaluate(scenario)
        self.assertFalse(any(r["eligible"] for r in matrix))
        for plan in plans.values():
            self.assertEqual(plan["assignments"], [])
            self.assertEqual(plan["unassignedSessionIds"], ["design", "systems"])
            self.assertEqual(plan["totalDistanceMetres"], 0)

    def test_min_distance_then_deterministic_tie(self):
        scenario = deepcopy(SCENARIO)
        scenario["rooms"].append(dict(scenario["rooms"][1], id="alternate"))
        scenario["distances"]["systems"]["alternate"] = 120
        scenario["distances"]["design"]["alternate"] = 160
        self.assertEqual(evaluate(scenario)[1]["optimized"]["assignments"][0]["roomId"], "studio")
        scenario["distances"]["design"]["alternate"] = 155
        self.assertEqual(evaluate(scenario)[1]["optimized"]["assignments"][0]["roomId"], "alternate")

    def test_csrf_and_replay(self):
        c = Client(enforce_csrf_checks=True)
        self.assertEqual(send(c, self.best).status_code, 403)
        self.assertEqual(c.get(GET).status_code, 200)
        token = c.cookies["csrftoken"].value
        accepted = send(c, self.best, token=token)
        self.assertEqual(accepted.status_code, 200)
        self.assertEqual(accepted.json()["version"], 1)
        self.assertFalse(accepted.json()["duplicate"])
        self.assertTrue(send(c, self.best, token=token).json()["duplicate"])
        self.assertEqual(send(c, self.greedy, token=token).json()["error"], "stale_version")
        self.assertEqual(send(c, self.greedy, version=1, token=token).json()["error"], "already_committed")
        self.assertEqual(c.get(GET).json()["committedPlan"], self.initial["plans"]["optimized"])

    def test_mismatched_and_concurrent_confirmation(self):
        self.assertEqual(send(self.client, "fake-client-plan").status_code, 400)
        gate = Barrier(2, timeout=10)

        def run(plan):
            try:
                gate.wait()
                return send(Client(), plan)
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(run, (self.best, self.greedy)))
        self.assertEqual(sorted(r.status_code for r in results), [200, 409])
        self.assertEqual(next(r for r in results if r.status_code == 409).json()["error"], "stale_version")
        self.assertEqual(ContinuityCommit.objects.count(), 1)
        self.assertEqual(ContinuityCommit.objects.get().version, 1)

    def test_concurrent_replay(self):
        gate = Barrier(2, timeout=10)

        def run(_):
            try:
                gate.wait()
                return send(Client(), self.best)
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(run, range(2)))
        self.assertEqual([r.status_code for r in results], [200, 200])
        self.assertEqual(sorted(r.json()["duplicate"] for r in results), [False, True])
        self.assertEqual(ContinuityCommit.objects.get().version, 1)
