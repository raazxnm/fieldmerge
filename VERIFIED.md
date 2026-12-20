# Verification for FieldMerge 1.1

- React/Vite production build and the service worker were tested in Chromium.
- All 10 Django tests passed locally on SQLite: six cover planning, input validation, CSRF and confirmation, and four cover the original repair workflow. Django detected no pending model changes.
- The browser test verified both 1-of-2 nearest-first and 2-of-2 optimized results, all four room eligibility checks, the versioned confirmation request, persistence after reload and in a fresh session, and an unchanged repair API. No horizontal overflow at 390 px and no external requests in that run.
- The 1.1 repair browser regression simulates real network disconnection before queueing reports, checks offline reload and both reconnect orders, retries an actual event, and confirms that explicit resolution preserves the audit history. See `qa/README.md` to repeat the tests.
- Rooms, people, times, distances and availability are fictional. No campus trial was performed. Docker runtime, PostgreSQL and a public Render deployment were not exercised here. Use `DEPLOY.md` and repeat the demo on your own HTTPS deployment.
