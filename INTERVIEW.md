# Present FieldMerge

## A 30-second introduction

“When campus equipment fails, staff have two separate jobs: keep classes running and fix the equipment. FieldMerge compares room recovery plans, explains its constraints, and records a coordinator's decision. The separate repair desk preserves conflicting offline reports until a supervisor resolves them.”

## Show, don't just describe

Open the two technician views. Each includes a supervisor review card for the demo. Point out the same starting ticket version, then save opposing reports while disconnected. Synchronize in both orders using fresh tickets. Show that one late report doesn't overwrite the other. Discuss the visible ticket history, then apply an explicit supervisor decision. End by reloading while offline and showing that the browser outbox survives.

## The 1.1 follow-up: keep classes running

After showing the unresolved repair history, open **Class continuity**. The nearest-first plan places only one of two fictional classes because the small class takes the only room that fits the large one. The optimized plan places both, checking seats, equipment, step-free access, and availability before minimizing distance. Confirm it and reload. Explain why this confirmation is separate from repairing the equipment.

A clean interview claim: “I can explain why a locally sensible choice failed, what the optimizer prioritizes, and what we'd need to validate with a real coordinator.” Only claim an interview, campus adoption, or a coordinator conversation if it actually happened. See the [one-coordinator validation plan](CONTINUITY.md#verify-with-one-coordinator).

## Questions to expect

- **Why IndexedDB?** It stores structured offline records across page reloads. A service worker caches the app shell; it is not the report database.
- **What prevents duplicate writes?** A queued report keeps its operation ID across retries. The server treats retries of the same logical operation idempotently, including a retry after a lost response.
- **Why not rely on timestamps?** Device clocks may be wrong and send order is not edit order. A base version tells the server which ticket state the technician actually saw.
- **Why not silently merge everything?** Opposing statuses cannot both be the current state. The system preserves both reports and asks a supervisor to make the decision. Version-checking the decision prevents silently overwriting a newer report.
- **Is it production ready?** No. It's a demo of the synchronization workflow, not a secured ticketing system. The device selector is not user authentication; do not use real data.

## Claim only what you did

Be explicit that the initial implementation was AI-assisted. After running the demo, you can describe what you personally verified, any deployment or code changes you actually completed, and the design trade-offs you can explain. Don't say “I wrote every line” or “I deployed it” unless true. A concrete contribution beats a vague claim: “I reproduced both sync orders, inspected the outbox, and compared the server audit records” is useful if you actually did it.

## Three worthwhile extensions

1. Add real per-campus authentication and technician/supervisor authorization enforced by the server, including access tests.
2. Add an end-to-end flaky-network regression suite: delayed arrivals, lost responses, page reloads, duplicate retries, and a supervisor decision racing a new report.
3. Add safe photo attachments with an upload outbox, retry progress, quota limits and retention rules, without blocking the text report.

