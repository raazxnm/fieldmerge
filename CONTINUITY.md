# Class continuity | FieldMerge 1.1

A repair ticket tells staff what's broken. Class continuity helps a coordinator decide what to do about classes while the issue is still open. It is a separate, online tabletop exercise: it does not close a repair ticket, book rooms, or notify anyone. Classes, rooms, times, distances, and availability are fictional.

## Try the scenario

1. Run the seeded demo from the README and open **Class continuity** while online.
2. The shared AV outage displaces two classes in the same slot. The 25-person Design workshop needs a projector and step-free access. The 70-person Systems lecture also needs a microphone.
3. Compare the plans:
   - **Nearest-first:** the workshop takes Central Hall (60 m). The lecture has no eligible unused room. **1 of 2 classes placed.**
   - **Optimized:** the workshop moves to Design Studio (155 m), leaving Central Hall (85 m) for the lecture. **2 of 2 classes placed, 240 m total.** The 60 m baseline covers only one class, so compare coverage before distance.
4. Open **Why rooms qualify or fail**. East Loft fails step-free access; AV Annex is unavailable during the slot; Seminar Room lacks the necessary capacity and equipment.
5. Click **Confirm demo plan**, then reload and check that the confirmation persists. This is a database record of a demo decision only. Return to the repair desk and check that confirming a plan does not resolve a repair.

## How it works

A room is eligible only if it's available for the slot, has enough seats and the required equipment, and meets the access requirement. A room cannot be assigned twice in that slot. The exact search checks feasible pairings, including leaving a class unassigned when necessary, first maximizes classes placed and only then minimizes total walking distance. That's appropriate for this tiny fixture. The nearest-first result assumes the workshop is processed first; processing the more constrained lecture first also works in this fixture. Exact search removes that order dependence by evaluating all feasible assignments, rather than claiming every heuristic fails. A real timetable could use a matching or optimization solver, current room inventory, and actual accessible walking routes.

## Verify with one coordinator

Ask a single academic coordinator to walk through the fictional example with you. Start with their current question: “Two rooms go down at once. What do you check before moving either class?” Ask them to choose rooms before showing the optimized plan. Then ask which constraints are missing, who should approve the move, and what they'd need to trust the suggestion. Use fictional data throughout. Write down what they actually said, one change you made, and whether they preferred the revised workflow. Until that happens, call it an unvalidated prototype, not a campus pilot or a placement result.

For the repeatable browser and backend checks, see [QA](qa/README.md), including `bash qa/run-continuity.sh`. For installation and the existing two-device demo, go back to [README](README.md).
