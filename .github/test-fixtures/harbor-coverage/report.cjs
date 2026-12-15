const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createCoverageMap } = require('istanbul-lib-coverage');
const { createInstrumenter } = require('istanbul-lib-instrument');

const root = path.resolve(__dirname, '../../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'harbor-coverage-'));
const stage = path.join(tmp, 'app');
const counters = path.join(tmp, 'counters');
const scope = ['src/data.ts', 'src/main.ts', 'src/state.ts', 'src/world.ts'];
function command(cmd, args, cwd, extra = {}) {
  return execFileSync(cmd, args, { cwd, env: { ...process.env, ...extra }, stdio: 'inherit', timeout: 120000 });
}
function append(file, content) { fs.appendFileSync(path.join(stage, file), '\n' + content + '\n'); }
function main() {
  fs.mkdirSync(stage);
  fs.mkdirSync(counters);
  const checkout = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  fs.writeFileSync(path.join(tmp, 'source.tar'), execFileSync('git', ['archive', checkout], { cwd: root, maxBuffer: 32 * 1024 * 1024 }));
  command('tar', ['-xf', path.join(tmp, 'source.tar'), '-C', stage], root);
  fs.symlinkSync(fs.realpathSync(path.join(root, 'node_modules')), path.join(stage, 'node_modules'), 'junction');
  const runtime = fs.readdirSync(path.join(stage, 'src')).filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts')).map(f => 'src/' + f).sort();
  assert.deepEqual(runtime, scope);
  const map = createCoverageMap({});
  for (const name of scope) {
    const file = path.join(stage, name);
    const instrument = createInstrumenter({ esModules: true, coverageGlobalScope: 'globalThis', coverageGlobalScopeFunc: false, parserPlugins: ['typescript'] });
    const source = instrument.instrumentSync(fs.readFileSync(file, 'utf8'), name);
    fs.writeFileSync(file, source);
    map.addFileCoverage(instrument.lastFileCoverage());
  }
  append('tests/state.test.ts', fs.readFileSync(path.join(__dirname, 'state-cases.ts'), 'utf8'));
  for (const name of ['state', 'world']) {
    append('tests/' + name + '.test.ts', `import { afterAll as afterCoverage } from 'vitest';
import { writeFileSync as writeCoverage } from 'node:fs';
afterCoverage(() => writeCoverage(process.env.HARBOR_COUNTERS + '/unit-${name}.json', JSON.stringify(globalThis.__coverage__ || {})));`);
  }
  const spec = path.join(stage, 'e2e/core-play-smoke.spec.ts');
  const original = fs.readFileSync(spec, 'utf8');
  const anchor = 'errors.push(message.text());';
  assert.equal(original.split(anchor).length, 2);
  fs.writeFileSync(spec, original.replace(anchor,
    'if (!message.location().url.endsWith("/favicon.ico")) errors.push(message.text());'));
  append('e2e/core-play-smoke.spec.ts', fs.readFileSync(path.join(__dirname, 'browser-cases.ts'), 'utf8'));
  append('e2e/core-play-smoke.spec.ts', `import { writeFileSync as writeCoverage } from 'node:fs';
test.afterEach(async ({page}, info) => {
  if (info.status !== 'passed') return;
  const coverage = await page.evaluate(() => globalThis.__coverage__);
  expect(coverage).toBeTruthy();
  writeCoverage(process.env.HARBOR_COUNTERS + '/browser-' + info.testId + '.json', JSON.stringify(coverage));
});`);
  const config = path.join(stage, 'playwright.config.ts');
  const originalConfig = fs.readFileSync(config, 'utf8');
  const launchAnchor = 'trace: "retain-on-failure",';
  assert.equal(originalConfig.split(launchAnchor).length, 2);
  fs.writeFileSync(config, originalConfig.replace(launchAnchor, `trace: "off",
    launchOptions: {
      executablePath: process.env.HARBOR_CHROMIUM || undefined,
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
    },`));
  const env = { HARBOR_COUNTERS: counters, CI: '1' };
  command(process.execPath, [require.resolve(path.join(root, 'node_modules/vitest/vitest.mjs')), 'run', 'tests'], stage, env);
  process.chdir(stage);
  try {
    require(path.join(root, 'node_modules/esbuild')).buildSync({
      entryPoints: ['src/main.ts'], bundle: true, format: 'iife',
      define: { 'import.meta.env.DEV': 'false' }, outfile: 'dist/file/game.js'
    });
  } finally { process.chdir(root); }
  command(process.execPath, [require.resolve(path.join(root, 'node_modules/@playwright/test/cli.js')), 'test', 'core-play-smoke.spec.ts', '--workers', '1', '--reporter', 'line'], stage, env);
  const files = fs.readdirSync(counters);
  assert.equal(files.filter(f => f.startsWith('browser-')).length, 9, 'Expected all nine browser reports');
  assert.equal(files.filter(f => f.startsWith('unit-')).length, 2, 'Expected both unit reports');
  assert.ok(files.includes('checkpoint-flower-box.json'), 'Expected coverage from before the flower-box reload');
  for (const f of files) map.merge(JSON.parse(fs.readFileSync(path.join(counters, f), 'utf8')));
  assert.deepEqual(map.files().sort(), scope);
  const { lines, branches } = map.getCoverageSummary().data;
  console.log(JSON.stringify({ checkout, scope, lines, branches }, null, 2));
}
try { main(); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
