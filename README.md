# AdBoardQA

A small web app for planning ad campaigns on digital billboards, and the test suite built around
it. Planners create campaigns and book screens; reviewers approve them; approved campaigns go
live. The app exists to be tested: its first version was written with bugs in it on purpose.

Node 20, TypeScript, Express, Vite, Cypress 13 and Vitest. Everything runs locally, no accounts
needed.

## Results

Every table here is filled in by `npm run results` from the files in
[`docs/evidence`](docs/evidence).

**The full suite, three times on GitHub Actions.** Retries are off, so a test that passes only
on the second try would show up as a failure. Three clean runs don't prove there are no flaky
tests.

<!-- runs:start -->

| CI run                                                                               | Commit    | Cypress tests | Passed | Failed | Time in the browser |
| ------------------------------------------------------------------------------------ | --------- | ------------: | -----: | -----: | ------------------: |
| [1](https://github.com/AbhiramCommits/AdBoardQA/actions/runs/51570896863/attempts/1) | `d574063` |            42 |     42 |      0 |                55 s |
| [2](https://github.com/AbhiramCommits/AdBoardQA/actions/runs/51570896863/attempts/2) | `d574063` |            42 |     42 |      0 |                52 s |
| [3](https://github.com/AbhiramCommits/AdBoardQA/actions/runs/51570896863/attempts/3) | `d574063` |            42 |     42 |      0 |                52 s |

<!-- runs:end -->

**The seeded bugs.** Eight known bugs were written into the first version and three
error-handling features were left out. A script puts each one back into today's code and runs the
test named after it. The [defect log](docs/DEFECT_LOG.md) has the outcome for each.

**Coverage of all server code** by the Vitest tests:

<!-- coverage:start -->

| Server code           | Statements | Branches | Functions |
| --------------------- | ---------: | -------: | --------: |
| **All**               |     98.89% |   95.16% |    98.21% |
| `app.ts`              |       100% |   95.23% |      100% |
| `auth.ts`             |       100% |   97.14% |      100% |
| `errors.ts`           |       100% |     100% |      100% |
| `seed.ts`             |       100% |     100% |      100% |
| `server.ts`           |         0% |       0% |        0% |
| `store.ts`            |       100% |    96.1% |      100% |
| `domain/campaign.ts`  |       100% |      99% |      100% |
| `domain/index.ts`     |       100% |     100% |      100% |
| `routes/campaigns.ts` |       100% |      70% |      100% |
| `routes/screens.ts`   |       100% |     100% |      100% |
| `routes/session.ts`   |       100% |     100% |      100% |

<!-- coverage:end -->

**Mutation testing.** StrykerJS makes small changes to the business rules and the store, and
checks that some server test fails. Coverage says a line ran; this says a test would notice if it
were wrong. The score is from the first complete run. No test was added and no mutant excluded
to raise it. [Full report](docs/evidence/mutation.html) (download to view).

<!-- mutation:start -->

| File                     | Mutants | Caught | Survived | Not reached | Score |
| ------------------------ | ------: | -----: | -------: | ----------: | ----: |
| `src/domain/campaign.ts` |     311 |    276 |       34 |           1 | 88.7% |
| `src/store.ts`           |     210 |    199 |        9 |           2 | 94.8% |
| **Both**                 |     521 |    475 |       43 |           3 | 91.2% |

<!-- mutation:end -->

## Sign-in

`POST /api/session` checks a password and returns a token signed with HMAC-SHA256, valid for
eight hours. Every other endpoint except the health check needs it. Only reviewers and admins
can approve or reject, and nobody can approve a campaign they created. The API used to believe
an `x-user` header; tests now check that such headers, edited tokens and missing tokens are
refused.

| Demo account            | Password                 |
| ----------------------- | ------------------------ |
| `planner@adboard.test`  | `planner-demo-password`  |
| `reviewer@adboard.test` | `reviewer-demo-password` |
| `admin@adboard.test`    | `admin-demo-password`    |

## How to run

```bash
npm ci
npm run dev                          # UI on :5173, API on :3001
npm run test:e2e                     # Cypress, needs the app running
npm run test:unit -- --coverage      # server tests
npx tsx scripts/replay-defects.ts    # starts the app itself, about 4 minutes
npm run test:mutation
```

Or with Docker: `docker compose up api web`, and `docker compose --profile test up
--abort-on-container-exit` for the tests.

Set `SESSION_SECRET` (32 characters or more) to keep people signed in across restarts.
`ALLOW_TEST_RESET=1` adds an endpoint that wipes the data without a sign-in. The dev script and
Docker Compose set it for the tests; leave it off anywhere else.

## How the tests are organised

- `app/test`: business rules, API and storage, without a browser.
- `cypress/e2e`: the workflow through the UI, response formats, failed requests, sign-in, and
  one test per logged defect. Selectors live in page objects under `cypress/support/pages`.
- CI runs lint, types and server tests, then a few smoke tests, then the rest in two shards. A
  last job writes a summary with every failure.

The [test plan](docs/TEST_PLAN.md) maps each business rule to its tests.

## Limitations

- The bugs were known when the tests were written. The replay shows that the tests catch those
  bugs, not how many unknown ones they would find.
- Accounts are fixed in the code. There is no sign-up, password change, rate limit or way to
  revoke a token before it expires.
- Data is one JSON file, written by one process.
- Only Electron, Cypress' built-in browser, is tested.

## What I learned

- A test that passes proves little until I have seen it fail. When I put each bug back, the test
  for the missing retry button still passed. The error banner it looked for was always on the
  page, which was a bug of its own that nobody had planted.
- Checking a rule is not enough if the input can be forged. The API refused self-approval, but
  it took the reviewer's name from the browser, so typing another name got around it.
- Coverage and mutation testing answer different questions. Nearly every line of the server code
  runs in a test, yet about one small change in eleven to the rules and the store goes unnoticed.
- Automatic retries hide real bugs. With them off, the first CI run failed on a test
  that typed into a form just as it was redrawn. A person typing fast would have lost their
  input the same way.

## License

[MIT](LICENSE)
