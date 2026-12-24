# AdBoardQA Test Plan

## 1. Scope

AdBoardQA validates the DOOH campaign scheduling workflow from campaign creation through
publication. The plan covers:

- the Express REST API and its pure domain rules (`app/src/domain/campaign.ts`),
- the Vanilla TypeScript UI served by Vite,
- sign-in, signed sessions and roles,
- the browser-level Cypress journey with network interception and failure simulation,
- the contract between UI and API for every endpoint the UI calls.

Out of scope: real DOOH player delivery, creative asset ingestion, external sign-in
providers, persistent production databases, and third-party ad-server integrations. The app uses a seeded
JSON store so that every run is deterministic.

## 2. Workflow under test

```
Campaign list
   │
   ├─ Create campaign (draft)
   │      name, advertiser, budget, start/end window
   │
   ├─ Schedule flights (still draft)
   │      screen, start/end dates inside the campaign window, daily budget
   │      → totals: booked budget, remaining budget, impressions, blended CPM
   │
   ├─ Submit for approval (draft → pending_approval)
   │      requires at least one flight; locks flight edits
   │
   ├─ Reviewer decision
   │      approve → approved     (requires a different reviewer)
   │      reject  → draft        (requires a reason; records last rejection)
   │
   └─ Publish (approved → live)
```

The four UI screens are: campaign list, campaign builder, flight scheduler, and the
review/approve/publish panel. The state machine has four statuses (`draft`,
`pending_approval`, `approved`, `live`) and four events (`submit`, `approve`, `reject`,
`publish`).

## 3. Risk-based priority

| Area                                 | Risk     | Why                                                                                         | Priority |
| ------------------------------------ | -------- | ------------------------------------------------------------------------------------------- | -------- |
| Approval segregation                 | Critical | A planner approving their own spend defeats financial control (ADQA-011).                   | P0       |
| Budget and pricing arithmetic        | High     | Negative or overflowing flight budgets corrupt spend commitments (ADQA-001).                | P0       |
| Campaign / flight editing after lock | High     | Post-approval edits bypass the review gate (ADQA-006).                                      | P0       |
| Duplicate submission                 | High     | Double-clicking can create duplicate campaigns and duplicate billing (ADQA-005).            | P0       |
| Transition state machine             | High     | Publishing a draft or re-approving a live campaign breaks the release contract.             | P0       |
| Overlap and date windows             | Medium   | Incorrect overlap detection blocks valid inventory or allows double-booking (ADQA-002/003). | P1       |
| Network/API failures                 | Medium   | Users need a recovery path when the API is unavailable (ADQA-008/009/010).                  | P1       |
| Money display accuracy               | Medium   | A plan can be approved on the wrong displayed total (ADQA-007).                             | P1       |
| Name and field bounds                | Low      | Long names are a data-quality issue, not a spend issue (ADQA-004).                          | P2       |
| REST contract drift                  | Medium   | UI assumptions silently break when payload shape changes.                                   | P1       |

## 4. Smoke vs regression split

`@smoke` is five tests: signing in and out, one creation path, one flight booking,
one submit/approve path, and the complete create → schedule → approve → publish journey. It is
deliberately narrow: it answers “is the product usable right now?” and runs first on every pull
request.

`@regression` is the broad safety net: validation boundaries, every illegal transition, budget
and overlap mathematics, deletion and recomputation, REST schemas for every UI endpoint,
network/server failure handling, refused sign-ins, and one named test per logged defect. Regression runs only
after smoke passes, and is sharded two ways in CI.

Rationale: smoke must stay fast enough to block a broken build immediately. Regression can spend
longer because it protects the rules and edge cases that are expensive to debug after release.
No test carries both tags, which keeps the counts unambiguous.

## 5. Traceability matrix — business rules

| Rule  | Statement                                                                                         | Covering test(s)                                                                                                                                                                   |
| ----- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR-01 | Campaign name, advertiser, budget, start and end are required; name ≤ 120 characters.             | `campaign-create.cy.ts` “shows inline field errors for every required campaign field”; ADQA-004; domain unit tests.                                                                |
| BR-02 | Campaign end date must be strictly after start date.                                              | `campaign-create.cy.ts` “rejects a campaign whose end date is before its start date”.                                                                                              |
| BR-03 | Campaign budget is a positive whole number of cents and within the ceiling.                       | `campaign-create.cy.ts` “rejects a zero-dollar campaign budget”; domain unit tests.                                                                                                |
| BR-04 | Flight dates must sit inside the campaign window; flight end ≥ start; same-day flights are valid. | ADQA-002; domain unit tests; flight-window/out-of-window unit cases.                                                                                                               |
| BR-05 | Daily flight budget must be a positive whole number of cents.                                     | ADQA-001; domain unit tests.                                                                                                                                                       |
| BR-06 | Sum of flight costs may not exceed the campaign budget.                                           | `flight-scheduling.cy.ts` “rejects a flight that overflows the campaign budget”; domain unit tests.                                                                                |
| BR-07 | A screen cannot have overlapping flights on the same campaign; adjacent ranges are allowed.       | `flight-scheduling.cy.ts` “rejects overlapping dates…”; ADQA-003; domain unit tests.                                                                                               |
| BR-08 | Flights can only be added or deleted while the campaign is a draft.                               | ADQA-006; `approval-workflow.cy.ts` “cannot submit a campaign with no flights” indirectly checks the draft gate.                                                                   |
| BR-09 | Status transitions follow draft → pending_approval → approved → live; reject returns to draft.    | `approval-workflow.cy.ts` “submits and approves…”, “rejects with a reason…”, “refuses every illegal status transition with 409”; unit test table covers all 16 status/event pairs. |
| BR-10 | Only a signed-in reviewer or admin can approve or reject, and never a campaign they created.      | `sign-in.cy.ts` "does not let a planner approve by forging the reviewer"; ADQA-011; `app/test/auth.test.ts`.                                                                       |
| BR-11 | Rejection requires a non-empty reason and is recorded.                                            | “rejects a missing rejection reason…”; “rejects with a reason…”.                                                                                                                   |
| BR-12 | Publish is legal only from approved.                                                              | “publishes an approved campaign to live”; illegal-transition table.                                                                                                                |
| BR-13 | Flight costs, totals and remaining budget are accurate to the cent in UI and API.                 | ADQA-007; “books a flight and computes cost and impressions”; “deletes a flight and recomputes the totals”.                                                                        |
| BR-14 | The UI recovers from server/network failures with retry or an explicit conflict message.          | ADQA-008, ADQA-009, ADQA-010; resilience spec.                                                                                                                                     |
| BR-15 | Every endpoint the UI calls honours the documented REST contract.                                 | `api-contract.cy.ts` (six tests, all UI endpoints plus reset and 409).                                                                                                             |
| BR-16 | Every data endpoint needs a valid, unedited, unexpired session.                                   | `sign-in.cy.ts` "refuses every data endpoint without a session", "refuses a token whose role was edited"; `app/test/auth.test.ts`.                                                 |

## 6. Defects

Each test starts with the ID of its defect. The [defect log](DEFECT_LOG.md) lists them and
records whether each test catches its defect when it is put back.

## 7. Server tests

`app/test` covers the business rules (including all 16 status/event pairs), the API through
supertest, sign-in and roles, and the JSON file behind the store. Coverage counts all of
`app/src`. Mutation testing covers `src/domain` and `src/store.ts`.

## 8. Entry and exit criteria

**Entry:** `npm run dev` serves API and UI; `POST /api/test/reset` returns 200; the seed exposes
6 screens and 4 campaigns.

**Exit:** `npm run typecheck`, `npm run lint`, `npm run test:unit`, and `npm run test:e2e` all
pass; `scripts/replay-defects.ts` reports every defect as caught; the smoke suite passes on its own;
the triage report is generated from the same run.
