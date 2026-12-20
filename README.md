# FieldMerge 1.1

FieldMerge helps a campus keep classes running during equipment outages while tracking the underlying repair. Class continuity explains which rooms can take displaced classes. The separate repair desk keeps conflicting offline technician reports until a supervisor reviews them.

**Demo only:** the technician and supervisor profiles are not authentication or authorization. Use seeded or fictional data only. Do not enter names, contact details, credentials, or real maintenance reports.

**New in 1.1: Class continuity.** Two classes lose their rooms during a fictional AV outage. Compare a nearest-first room assignment with an optimized plan that places both classes, then confirm it in the demo database. The plan does not change the repair ticket, book real rooms, or notify anyone. [Try Class continuity](CONTINUITY.md).

## Keep v1 intact

Unzip 1.1 into a new directory; do not extract over v1 or copy its database into 1.1. Run the setup below from the new directory to create a fresh demo database. If v1 is already running on port 8000, use `python manage.py runserver 127.0.0.1:8001` for 1.1 and substitute port 8001 in the browser and health check. Separate ports also isolate browser caches and unsynced reports.

![Class continuity compares nearest-first and optimized room allocations](docs/continuity-desktop.png)

## Run on a Mac

From the unzipped project root, with Python 3.12, Node.js 22 and npm installed (matching the Docker build):

```sh
cd frontend
npm ci
npm run build
cd ..
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py seed_demo
python manage.py runserver 127.0.0.1:8000
```

Open http://127.0.0.1:8000. Keep the same address in both tabs so browser storage and the service worker use the same origin. Use the **built app**, not the Vite dev server, to demonstrate the service worker. For normal frontend development use `npm run dev` in `frontend/` with Django running on port 8000; Vite proxies API calls.

## Three-minute proof

1. While online, open the seeded projector ticket as technician A and technician B in two tabs on the same origin. Use the app's separate device links (or `?device=tech-a` and `?device=tech-b`). Confirm both technicians have the same base version before changing anything.
2. Use **Go offline** on both device views. On A select **Fixed** and report “Picture returned after reseating the cable.” On B select **Still broken** and report “Picture cut out again during the second test.” Click **Save report** in each view. Check both outboxes before reconnecting.
3. Click **Reconnect & sync** on A, then B. Refresh the ticket using the supervisor card on either connected device: both reports and their different proposed outcomes should be visible, and the ticket should require review. The second report must not erase the first.
4. As supervisor, **Refresh latest**, read both reports, and **Save resolution** with a reason. The decision updates the ticket without deleting the reports. If someone updates the ticket first, refresh and reassess rather than forcing the previous decision.
5. Repeat with a fresh seeded ticket or a fresh local demo database, reversing the sync order. The late report is still retained, review is still required, and a supervisor still has to decide. Identical retries are one logical submission, rather than an extra audit record.

**Real offline check:** load the production build and open the ticket online first so its assets and data are present. Using the browser's Network panel, set the technician tab to Offline, save a report and reload while offline. Confirm the loaded ticket and queued report survive, restore connectivity, then sync and check the server. Do not use “Disable cache,” bypass the service worker, or clear site data for this test. The per-device switch is the deterministic way to simulate two disconnected technicians without turning off the supervisor's connection. IndexedDB is scoped to the origin and browser profile; clearing site data deletes unsynced reports.

## Validate locally

```sh
python manage.py check
python manage.py test
curl -fsS http://127.0.0.1:8000/healthz
(cd frontend && npm ci && npm run build)
```

Then repeat the browser proof above and try [Class continuity](CONTINUITY.md). See [QA and automated checks](qa/README.md), [deployment](DEPLOY.md), and the [interview walkthrough](INTERVIEW.md).

## How the pieces fit

```text
Technician A ─ IndexedDB outbox ─┐
                               ├─ Django API ─ ticket + append-only events
Technician B ─ IndexedDB outbox ─┘                  │
                                                  └─ versioned ticket projection
```

The service worker caches only the app shell. Each device keeps a separate cached ticket list and outbox in IndexedDB. The API treats an exact event resend as the same write, compares reports against the version each technician saw, and retains both incompatible reports. Display order is server receipt order, not proof of when a repair physically happened. An explicit supervisor decision becomes another event; it does not edit the original reports.

**Source tour:** `frontend/src/store.js` owns local storage and network calls; `frontend/src/main.jsx` owns the repair demo flow and navigation; `frontend/src/Continuity.jsx` shows the room plans; `server/continuity.py` applies room constraints and records the online confirmation; `frontend/gen-sw.mjs` builds the offline shell; `server/views.py` validates events and projects ticket state; `server/models.py` declares database invariants; `qa/` reproduces the two-browser proof.
# fieldmerge
