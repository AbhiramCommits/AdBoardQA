# Defect log

Apart from ADQA-012 and 013, these defects were not found in a finished product. The first commit of the app (`e22b9e9`)
was written with eight known bugs in it, so that the Cypress suite would have something real to
catch. Three more entries (ADQA-008 to 010) were error-handling features the first version did
not have. The fixes and the tests came in `6276e78` and `601f75e`, the same evening.

What the log can show is whether each named test really catches its bug. `scripts/replay-defects.ts`
puts every defect back into the current code, one at a time, and runs that test and the server
tests. Each test must pass before the change and fail after it. The outcome is in
[`evidence/defect-replay.json`](evidence/defect-replay.json).

<!-- replay:start -->

| Defect   |                                           | Caught by its Cypress test | Server tests that fail |
| -------- | ----------------------------------------- | -------------------------- | ---------------------: |
| ADQA-001 | Negative daily budget accepted            | yes                        |                      2 |
| ADQA-002 | Same-day flights rejected                 | yes                        |                      2 |
| ADQA-003 | Adjacent flights rejected as overlapping  | yes                        |                      2 |
| ADQA-004 | 300-character names accepted              | yes                        |                      1 |
| ADQA-005 | Double-click creates two campaigns        | yes                        |                      0 |
| ADQA-006 | Flights deletable after approval          | yes                        |                      3 |
| ADQA-007 | Cents missing in the UI                   | yes                        |                      0 |
| ADQA-008 | No retry after a failed create            | yes                        |                      0 |
| ADQA-009 | No retry when screens fail to load        | yes                        |                      0 |
| ADQA-010 | Publish conflict shown as a form error    | yes                        |                      0 |
| ADQA-011 | Creators approve their own campaigns      | yes                        |                      2 |
| ADQA-012 | Error banner shown before anything failed | yes                        |                      0 |
| ADQA-013 | Typing lost while a flight is saved       | yes                        |                      0 |

<!-- replay:end -->

The tests are in `cypress/e2e/defect-regressions.cy.ts`, and in `cypress/e2e/resilience.cy.ts`
for 008 to 010. Their names start with the ID.

## Seeded bugs

**ADQA-001, negative daily budget accepted.** `validateDailyBudget` only checked for a whole
number. A flight at -$500 a day was booked and raised the remaining budget. Now a 422.

**ADQA-002, same-day flights rejected.** `validateFlightWindow` used `end <= start`. Flights
include both their first and last day, so one that starts and ends on the same day is valid.

**ADQA-003, adjacent flights rejected.** `rangesOverlap` widened both ranges by a day, so a
flight ending on the 10th blocked one starting on the 11th.

**ADQA-004, 300-character names accepted.** The limit of 120 existed as a constant that nothing
used.

**ADQA-005, a double-click created two campaigns.** The form had no guard while a request was
running. It now ignores a second submit and disables the button.

**ADQA-006, flights deletable after approval.** `addFlight` checked that the campaign was a
draft, `deleteFlight` did not. Now a 409.

**ADQA-007, cents missing in the UI.** `formatCents` rounded to whole dollars, so $300.03 was
shown as $300.

**ADQA-011, creators could approve their own campaigns.** Nothing compared the reviewer with
the creator. Now a 409. The first fix still believed whatever reviewer name the browser sent, so
a planner could type somebody else's address. The reviewer is now the signed-in account.

## Missing error handling

**ADQA-008, no retry after a failed create.** A 500 was shown like a validation error. It now
gets a banner with a retry button. Its test first passed even with the defect put back, which is
how ADQA-012 was found.

**ADQA-009, no retry when the screens fail to load.** Campaign and screens were loaded together,
so one failure replaced the whole page. They now load separately, with a retry for the screens.

**ADQA-010, a publish conflict looked like a form error.** A 409 now has its own message.

## Bugs nobody planted

**ADQA-012, the error banner was always visible.** "Campaign could not be created" stood on the
form before anything had failed, because the banner's `display: flex` beat its `hidden`
attribute. The test for ADQA-008 looked for a visible banner after a failure, so it could not
fail. It now also checks that the banner is absent before.

**ADQA-013, typing was lost while a flight was being saved.** The page redraws the form when the
server answers, so anything typed in between vanished. On a slow CI runner this made the test for
ADQA-003 fail in [the first CI run without automatic
retries](https://github.com/AbhiramCommits/AdBoardQA/actions/runs/51569525983/attempts/1). The form is now locked until the server answers.
