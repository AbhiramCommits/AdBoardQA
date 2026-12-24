/**
 * Puts each logged defect back into the code, one at a time, and records whether
 * its named Cypress test and the server tests notice. The files are restored
 * afterwards.
 *
 *   npx tsx scripts/replay-defects.ts             # all of them
 *   npx tsx scripts/replay-defects.ts ADQA-003    # one
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

interface Defect {
  id: string;
  title: string;
  file: string;
  correct: string;
  defective: string;
  spec: string;
}

const DOMAIN = 'app/src/domain/campaign.ts';
const STORE = 'app/src/store.ts';
const REGRESSIONS = 'cypress/e2e/defect-regressions.cy.ts';
const RESILIENCE = 'cypress/e2e/resilience.cy.ts';

const DEFECTS: Defect[] = [
  {
    id: 'ADQA-001',
    title: 'Negative daily budget accepted',
    file: DOMAIN,
    correct: `!Number.isInteger(dailyBudgetCents) ||
    dailyBudgetCents <= 0`,
    defective: `!Number.isInteger(dailyBudgetCents)`,
    spec: REGRESSIONS,
  },
  {
    id: 'ADQA-002',
    title: 'Same-day flights rejected',
    file: DOMAIN,
    correct: `if (end.getTime() < start.getTime()) {`,
    defective: `if (end.getTime() <= start.getTime()) {`,
    spec: REGRESSIONS,
  },
  {
    id: 'ADQA-003',
    title: 'Adjacent flights rejected as overlapping',
    file: DOMAIN,
    correct: `return aStart.getTime() <= bEnd.getTime() && aEnd.getTime() >= bStart.getTime();`,
    defective: `return aStart.getTime() <= bEnd.getTime() + DAY_MS && aEnd.getTime() >= bStart.getTime() - DAY_MS;`,
    spec: REGRESSIONS,
  },
  {
    id: 'ADQA-004',
    title: '300-character names accepted',
    file: DOMAIN,
    correct: `if (name.trim().length > MAX_CAMPAIGN_NAME_LENGTH) {`,
    defective: `if (name.trim().length > Infinity) {`,
    spec: REGRESSIONS,
  },
  {
    id: 'ADQA-005',
    title: 'Double-click creates two campaigns',
    file: 'web/src/pages/CampaignBuilderPage.ts',
    correct: `    if (inFlight) {
      return;
    }
    inFlight = true;
    clearFormError(root);
    hideBanner();
    setBusy(true);`,
    defective: `    clearFormError(root);
    hideBanner();`,
    spec: REGRESSIONS,
  },
  {
    id: 'ADQA-006',
    title: 'Flights deletable after approval',
    file: STORE,
    correct: `  deleteFlight(campaignId: string, flightId: string, actor: string): CampaignDetail {
    const campaign = this.requireCampaign(campaignId);
    if (!isEditableStatus(campaign.status)) {`,
    defective: `  deleteFlight(campaignId: string, flightId: string, actor: string): CampaignDetail {
    const campaign = this.requireCampaign(campaignId);
    if (false) {`,
    spec: REGRESSIONS,
  },
  {
    id: 'ADQA-007',
    title: 'Cents missing in the UI',
    file: 'web/src/format.ts',
    correct: `  return \`\${sign}$\${dollars}.\${remainder}\`;`,
    defective: `  void [dollars, remainder];
  return \`\${sign}$\${Math.round(absolute / 100).toLocaleString('en-US')}\`;`,
    spec: REGRESSIONS,
  },
  {
    id: 'ADQA-008',
    title: 'No retry after a failed create',
    file: 'web/src/pages/CampaignBuilderPage.ts',
    correct: `if (error instanceof ApiRequestError && error.status < 500) {`,
    defective: `if (error instanceof ApiRequestError) {`,
    spec: RESILIENCE,
  },
  {
    id: 'ADQA-009',
    title: 'No retry when screens fail to load',
    file: 'web/src/pages/FlightSchedulerPage.ts',
    correct: `      const response = await api.listScreens();
      screens = response.screens;
    } catch {`,
    defective: `      const response = await api.listScreens();
      screens = response.screens;
    } catch {
      root.innerHTML = \`\${header}<div class="card"><p data-cy="load-error">The scheduler could not be loaded.</p></div>\`;
      return;`,
    spec: RESILIENCE,
  },
  {
    id: 'ADQA-010',
    title: 'Publish conflict shown as a form error',
    file: 'web/src/pages/ApprovalPage.ts',
    correct: `if (error.status === 409) {`,
    defective: `if (false) {`,
    spec: RESILIENCE,
  },
  {
    id: 'ADQA-011',
    title: 'Creators approve their own campaigns',
    file: STORE,
    correct: `      event === 'approve' &&
      actor.trim()`,
    defective: `      false &&
      actor.trim()`,
    spec: REGRESSIONS,
  },
  {
    id: 'ADQA-012',
    title: 'Error banner shown before anything failed',
    file: 'web/src/styles.css',
    correct: `[hidden] {
  display: none !important;
}`,
    defective: '',
    spec: 'cypress/e2e/campaign-create.cy.ts',
  },
  {
    id: 'ADQA-013',
    title: 'Typing lost while a flight is saved',
    file: 'web/src/pages/FlightSchedulerPage.ts',
    correct: `    setDisabled(form, true);`,
    defective: '',
    spec: RESILIENCE,
  },
];

interface TestReport {
  tests: Array<{ title: string; state: string; error: string | null }>;
}

const REPORTS = 'cypress/reports/json';
const servers: ChildProcess[] = [];

function startServers(): void {
  for (const script of ['dev:api', 'dev:web']) {
    // Its own process group, so that npm's children stop with it.
    servers.push(spawn('npm', ['run', script], { detached: true, stdio: 'ignore' }));
  }
  const ready = spawnSync(
    'npx',
    [
      'wait-on',
      '--timeout',
      '60000',
      'http://localhost:3001/api/health',
      'http://localhost:5173',
    ],
    { encoding: 'utf8' },
  );
  if (ready.status !== 0) {
    throw new Error(`The app did not start: ${ready.stdout}${ready.stderr}`);
  }
}

function stopServers(): void {
  for (const server of servers.splice(0)) {
    if (server.pid) {
      process.kill(-server.pid, 'SIGTERM');
    }
  }
  spawnSync('npx', [
    'wait-on',
    '--reverse',
    '--timeout',
    '20000',
    'tcp:3001',
    'tcp:5173',
  ]);
}

function runCypressTest(defect: Defect): { failed: boolean; error: string | null } {
  fs.rmSync(REPORTS, { recursive: true, force: true });
  spawnSync(
    'npx',
    [
      'cypress',
      'run',
      '--config',
      'video=false,screenshotOnRunFailure=false',
      '--env',
      `grep=${defect.id}`,
      '--spec',
      defect.spec,
    ],
    { stdio: 'ignore' },
  );
  const files = fs.existsSync(REPORTS) ? fs.readdirSync(REPORTS) : [];
  const tests = files.flatMap(
    (file) =>
      (JSON.parse(fs.readFileSync(path.join(REPORTS, file), 'utf8')) as TestReport).tests,
  );
  const test = tests.find(
    (candidate) => candidate.title.includes(defect.id) && candidate.state !== 'pending',
  );
  if (!test) {
    throw new Error(`${defect.id}: its Cypress test did not run`);
  }
  return {
    failed: test.state === 'failed',
    error: test.error?.split('\n')[0]?.trim() ?? null,
  };
}

function failedServerTests(): number {
  const run = spawnSync(
    'npx',
    ['vitest', 'run', '--reporter=json', '--outputFile=../.replay.json'],
    { cwd: 'app', stdio: 'ignore' },
  );
  const report = JSON.parse(fs.readFileSync('.replay.json', 'utf8')) as {
    numFailedTests: number;
    numTotalTests: number;
  };
  fs.rmSync('.replay.json');
  if (run.error || report.numTotalTests === 0) {
    throw new Error('The server tests did not run');
  }
  return report.numFailedTests;
}

const chosen = process.argv[2]
  ? DEFECTS.filter((defect) => defect.id === process.argv[2])
  : DEFECTS;
const results = [];

for (const defect of chosen) {
  const original = fs.readFileSync(defect.file, 'utf8');
  if (original.split(defect.correct).length !== 2) {
    throw new Error(`${defect.id}: the code to change is not in ${defect.file} once`);
  }
  try {
    startServers();
    const fixed = runCypressTest(defect);
    stopServers();
    if (fixed.failed) {
      throw new Error(`${defect.id}: fails without the defect: ${fixed.error}`);
    }

    fs.writeFileSync(
      defect.file,
      original.replace(defect.correct, () => defect.defective),
    );
    startServers();
    const broken = runCypressTest(defect);
    const serverTests = failedServerTests();
    results.push({
      id: defect.id,
      title: defect.title,
      file: defect.file,
      caughtByNamedTest: broken.failed,
      error: broken.error,
      failedServerTests: serverTests,
    });
    console.log(
      `${defect.id} ${broken.failed ? 'caught' : 'MISSED'}, ${serverTests} server tests fail: ${broken.error}`,
    );
  } finally {
    fs.writeFileSync(defect.file, original);
    stopServers();
  }
}

if (!process.argv[2]) {
  fs.mkdirSync('docs/evidence', { recursive: true });
  fs.writeFileSync(
    'docs/evidence/defect-replay.json',
    `${JSON.stringify(results, null, 2)}\n`,
  );
}
process.exitCode = results.every((result) => result.caughtByNamedTest) ? 0 : 1;
