import json
import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from django.db import connections
from django.test import Client, TransactionTestCase
from .models import Ticket

URL = "/api/tickets/test/events/"

def payload(status="fixed", version=0, kind="report"):
    return dict(id=str(uuid.uuid4()), actor="Demo crew", kind=kind,
                status=status, note="Synthetic note", baseVersion=version)

def write(data, client=None):
    return (client or Client()).post(URL, json.dumps(data), content_type="application/json")

class TicketTests(TransactionTestCase):
    def setUp(self):
        Ticket.objects.create(id="test", title="Safety check", location="Fictional site", description="Demo")

    def race(self, *data):
        gate = Barrier(len(data), timeout=10)
        def send(item):
            try:
                gate.wait()
                return write(item)
            finally:
                connections.close_all()
        with ThreadPoolExecutor(max_workers=len(data)) as pool:
            return list(pool.map(send, data))

    def test_csrf_and_health(self):
        c = Client(enforce_csrf_checks=True)
        self.assertEqual(c.get("/healthz").json(), {"status": "ok"})
        self.assertEqual(write(payload(), c).status_code, 403)
        self.assertEqual(c.get("/api/tickets/").json()["tickets"][0]["version"], 0)
        self.assertEqual(c.post(URL, json.dumps(payload()), content_type="application/json",
                                HTTP_X_CSRFTOKEN=c.cookies["csrftoken"].value).status_code, 201)

    def test_duplicate_and_mismatch(self):
        a = payload()
        self.assertEqual(sorted(r.status_code for r in self.race(a,a)), [200,201])
        self.assertEqual(write({**a, "note":"different"}).json()["error"], "idempotency_mismatch")
        self.assertEqual(Ticket.objects.get().version, 1)

    def test_conflict_and_stale_after_resolution(self):
        a, b = payload(), payload("still_broken")
        self.assertEqual([r.status_code for r in self.race(a,b)], [201,201])
        t = Client().get("/api/tickets/").json()["tickets"][0]
        self.assertEqual(t["version"], 2)
        self.assertEqual(t["status"], "needs_review")
        self.assertEqual(set(t["conflictIds"]), {a["id"],b["id"]})
        self.assertEqual(write(payload(version=1,kind="resolution")).status_code, 409)
        r = payload(version=2,kind="resolution")
        s = payload("still_broken",version=2,kind="resolution")
        self.assertEqual(sorted(x.status_code for x in self.race(r,s)), [201,409])
        t = Client().get("/api/tickets/").json()["tickets"][0]
        opposite = "fixed" if t["status"] == "still_broken" else "still_broken"
        self.assertEqual(t["version"],3)
        self.assertEqual(write(payload(opposite,2)).json()["ticket"]["status"],"needs_review")
        self.assertEqual(write(payload("open",4)).json()["ticket"]["status"],"needs_review")

    def test_fresh_report_and_input_validation(self):
        self.assertEqual(write(payload()).status_code, 201)
        self.assertEqual(write(payload("still_broken",1)).json()["ticket"]["status"],"still_broken")
        self.assertEqual(write(payload(version=3)).status_code,409)
        self.assertEqual(write(payload(version=2,kind="resolution")).status_code,409)
        for bad in ({"actor":" "},{"baseVersion":True},{"id":"foo"},{"note":"a"*501},
                    {"kind":["report"]},{"status":[]},{"note":"\u0000"},{"note":"  "}):
            self.assertEqual(write({**payload(), **bad}).status_code,400)
