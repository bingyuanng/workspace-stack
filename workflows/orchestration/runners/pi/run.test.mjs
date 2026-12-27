import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./run.mjs', import.meta.url));
const inputs = { request: '  Fix pagination and preserve $(literal).\r\n  ', scope: 'Edit api/ only' };

function fixture(t, { install = true, mode = 'normal' } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'pi-orchestration-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const log = join(cwd, 'calls.jsonl');
  if (install) writeFileSync(join(cwd, 'pi'), `#!${process.execPath}
const fs = require('node:fs');
const argv = process.argv.slice(2);
const task = argv.at(-1);
const isBuild = task.includes('Authorized write scope');
fs.appendFileSync('calls.jsonl', JSON.stringify({ argv, cwd: process.cwd() }) + '\\n');
const emit = event => console.log(JSON.stringify(event));
const mode = ${JSON.stringify(mode)};
if (mode === 'exit') {
  console.error('PRIVATE STDERR');
  process.exit(1);
}
emit({ type: 'session', id: isBuild ? 'build-session' : 'verify-session' });
const answer = isBuild ? { status: 'implemented', evidence: 'private builder evidence' } : { status: 'clear', evidence: 'checked diff' };
emit({ type: 'message_end', message: { role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text: JSON.stringify(answer) }] } });
if (mode === 'truncated') emit({ type: 'message_end', message: { role: 'assistant', stopReason: 'length', content: [{ type: 'text', text: 'partial text' }] } });
emit({ type: 'agent_settled', aborted: false });
`, { mode: 0o700 });
  return {
    cwd,
    calls: () => readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line)),
    run(recipe = 'builder-verifier', args = inputs) {
      const result = spawnSync(process.execPath, [script], {
        cwd, input: JSON.stringify({ recipe, inputs: args }), env: { ...process.env, PATH: cwd }, encoding: 'utf8', timeout: 5_000,
      });
      assert.equal(result.status, 0, result.error?.message ?? result.stderr);
      return JSON.parse(result.stdout);
    },
  };
}

test('CLI fallback starts a fresh Pi process per assignment and preserves the original request', t => {
  const app = fixture(t);
  const run = app.run();
  assert.deepEqual(run.result, { status: 'clear', phase: 'verify', evidence: 'checked diff' });
  assert.deepEqual(run.children.map(child => child.runId), ['build-session', 'verify-session']);
  const calls = app.calls();
  assert.equal(calls.length, 2);
  for (const { argv, cwd } of calls) {
    assert.equal(cwd, app.cwd);
    assert.deepEqual(argv.slice(0, -1), ['--print', '--mode', 'json', '--no-session', '--no-extensions', '--no-mcp', '--no-skills', '--no-approve', '--']);
    assert.ok(argv.at(-1).includes(inputs.request));
    assert.doesNotMatch(argv.at(-1), /private builder evidence/);
  }
});

test('missing CLI, process failure, or truncated answers cannot advance the build', t => {
  for (const options of [{ install: false }, { mode: 'exit' }, { mode: 'truncated' }]) {
    const app = fixture(t, options);
    const result = app.run();
    assert.equal(result.result.status, 'blocked');
    assert.equal(result.result.phase, 'build');
    assert.equal(result.children.length, 1);
    assert.ok(result.children[0].error);
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE STDERR/);
    if (options.install !== false) assert.equal(app.calls().length, 1);
    else assert.match(result.children[0].error, /not found on PATH/);
  }
});

test('fallback rejects workflows requiring capabilities it cannot supply', t => {
  const app = fixture(t, { install: false });
  for (const recipe of ['best-of-n', 'council', 'parallel-lanes']) {
    const result = app.run(recipe, { ...inputs, lanes: [{ readOnly: false }] });
    assert.equal(result.status, 'blocked');
    assert.equal(result.children, undefined);
  }
});
