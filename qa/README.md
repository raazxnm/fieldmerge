# Browser smoke test

Run this against the built PWA, not a frontend dev server that omits its service worker. The origin must be localhost (or HTTPS). From this folder install Playwright and its Chromium for your platform:

```sh
npm install --no-save playwright
npx playwright install chromium
```

Run once against a new seeded database. Then stop the stack and use a second, new seeded database (do not reset or overwrite any database containing your work) and rerun in the opposite order:

```sh
BASE_URL=http://localhost:8000 node browser-smoke.cjs fixed-first
BASE_URL=http://localhost:8000 node browser-smoke.cjs broken-first
```

For an existing Chromium installation set CHROMIUM_PATH to its genuine executable. HEADED=1 shows the browser. The test uses two isolated browser contexts, the Chromium offline network switch (not just the app's demo toggle), and an independent reload before reconnecting. It requires service-worker control, confirms payloads use the same base version and distinct report IDs and actors, checks that both original notes appear in the conflict/timeline, retries an actual report payload, and resolves explicitly. The pages are opened at a 390px mobile viewport.

On macOS or Linux, after building the frontend and installing Python dependencies, `bash qa/run-both.sh` from the project root seeds two temporary databases and runs both orders without touching the regular demo database. Set PYTHON to your virtual environment's Python path if needed, and use an unused PORT if 8079 is occupied.

Optionally set SCREENSHOT_DIR to a writable directory to capture conflict-state screenshots at 390px and 1366px.

## Class Continuity (v1.1)

On the built local app, run `bash qa/run-continuity.sh` from the project root. It uses an isolated temporary SQLite database. You can also use `BASE_URL=http://localhost:8000 node qa/continuity-smoke.cjs` against a fresh local demo stack. The test compares the two plans, checks the eligibility reasons, verifies the optimized plan is actually posted with the current version and survives a reload and a new browser context, and verifies the repairs API did not change. The mobile browser checks for layout overflow and any outbound network requests. Optionally set SCREENSHOT_DIR for the dashboard evidence.
