/**
 * Rewrites the result tables in README.md and docs/DEFECT_LOG.md from the files in
 * docs/evidence, so no number is typed by hand.
 *
 *   npm run results
 *   npm run results -- --check   # fails if a table is out of date
 */
import * as prettier from 'prettier';
import fs from 'node:fs';
import { readResults } from './triage';

const EVIDENCE = 'docs/evidence';

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(`${EVIDENCE}/${file}`, 'utf8')) as T;
}

interface Coverage {
  [file: string]: Record<
    'statements' | 'branches' | 'functions',
    { covered: number; total: number; pct: number }
  >;
}

function runsTable(): string[] {
  const lines = [
    '| CI run | Commit | Cypress tests | Passed | Failed | Time in the browser |',
    '| --- | --- | ---: | ---: | ---: | ---: |',
  ];
  for (const number of [1, 2, 3]) {
    const { url, commit } = readJson<{ url: string; commit: string }>(
      `run-${number}/run.json`,
    );
    const specs = readResults(`${EVIDENCE}/run-${number}`);
    const sum = (key: 'tests' | 'passes' | 'failures' | 'durationMs') =>
      specs.reduce((total, spec) => total + spec[key], 0);
    lines.push(
      `| [${number}](${url}) | \`${commit.slice(0, 7)}\` | ${sum('tests')} | ${sum('passes')} | ${sum('failures')} | ${Math.round(sum('durationMs') / 1000)} s |`,
    );
  }
  return lines;
}

function coverageTable(): string[] {
  const lines = [
    '| Server code | Statements | Branches | Functions |',
    '| --- | ---: | ---: | ---: |',
  ];
  for (const [file, entry] of Object.entries(
    readJson<Coverage>('run-1/coverage-summary.json'),
  )) {
    const name =
      file === 'total' ? '**All**' : `\`${file.slice(file.indexOf('app/src/') + 8)}\``;
    lines.push(
      `| ${name} | ${entry.statements.pct}% | ${entry.branches.pct}% | ${entry.functions.pct}% |`,
    );
  }
  return lines;
}

function mutationTable(): string[] {
  const { files } = readJson<{
    files: Record<string, { mutants: Array<{ status: string }> }>;
  }>('mutation.json');
  const lines = [
    '| File | Mutants | Caught | Survived | Not reached | Score |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
  ];
  const all: string[] = [];
  const row = (name: string, statuses: string[]) => {
    const count = (...wanted: string[]) =>
      statuses.filter((status) => wanted.includes(status)).length;
    const caught = count('Killed', 'Timeout');
    const survived = count('Survived');
    const missed = count('NoCoverage');
    const total = caught + survived + missed;
    return `| ${name} | ${total} | ${caught} | ${survived} | ${missed} | ${((100 * caught) / total).toFixed(1)}% |`;
  };
  for (const [file, { mutants }] of Object.entries(files)) {
    const statuses = mutants.map((mutant) => mutant.status);
    if (statuses.length > 0) {
      all.push(...statuses);
      lines.push(row(`\`${file}\``, statuses));
    }
  }
  return [...lines, row('**Both**', all)];
}

function replayTable(): string[] {
  const results = readJson<
    Array<{
      id: string;
      title: string;
      caughtByNamedTest: boolean;
      failedServerTests: number;
    }>
  >('defect-replay.json');
  return [
    '| Defect | | Caught by its Cypress test | Server tests that fail |',
    '| --- | --- | --- | ---: |',
    ...results.map(
      (result) =>
        `| ${result.id} | ${result.title} | ${result.caughtByNamedTest ? 'yes' : '**no**'} | ${result.failedServerTests} |`,
    ),
  ];
}

const sections: Array<[string, string, () => string[]]> = [
  ['README.md', 'runs', runsTable],
  ['README.md', 'coverage', coverageTable],
  ['README.md', 'mutation', mutationTable],
  ['docs/DEFECT_LOG.md', 'replay', replayTable],
];

async function main(): Promise<void> {
  let stale = false;
  for (const [file, name, build] of sections) {
    const table = await prettier.format(build().join('\n'), { parser: 'markdown' });
    const text = fs.readFileSync(file, 'utf8');
    const pattern = new RegExp(`(<!-- ${name}:start -->\n)[^]*?(<!-- ${name}:end -->)`);
    if (!pattern.test(text)) {
      throw new Error(`${file} has no ${name} section`);
    }
    const updated = text.replace(
      pattern,
      (_match, start: string, end: string) => `${start}\n${table}\n${end}`,
    );
    if (updated !== text) {
      stale = true;
      if (!process.argv.includes('--check')) {
        fs.writeFileSync(file, updated);
      }
      console.log(`${file}: ${name} table changed`);
    }
  }
  process.exitCode = stale && process.argv.includes('--check') ? 1 : 0;
}

void main();
