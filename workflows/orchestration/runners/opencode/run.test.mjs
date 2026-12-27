import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { advance } from './run.mjs';

const state = {
  recipe: 'builder-verifier',
  inputs: { request: '  Fix pagination.\nKeep {placeholders}.  ', scope: 'Edit api/ only' },
};
const receipt = (key, agentId, verdict) => ({ key, agentId, ok: true, output: JSON.stringify(verdict) });

test('OpenCode dispatches to general and explore in separate native sessions', async () => {
  const first = await advance(state);
  assert.equal(first.status, 'dispatch');
  const [build] = first.jobs;
  assert.deepEqual([build.key, build.agent, build.description], ['build', 'general', 'Builder']);
  assert.ok(build.prompt.includes(state.inputs.request));
  assert.equal(Object.hasOwn(build, 'task_id'), false);

  const builder = receipt('build', 'ses_build', { status: 'implemented', evidence: 'Unshared builder output' });
  const next = await advance({ ...state, receipts: [builder] });
  const [verify] = next.jobs;
  assert.deepEqual([verify.key, verify.agent, verify.description], ['verify', 'explore', 'Independent verifier']);
  assert.match(verify.prompt, /Inspect without editing files/);
  assert.doesNotMatch(verify.prompt, /Unshared builder output/);
  const sameSession = receipt('verify', 'ses_build', { status: 'clear', evidence: 'Checked diff' });
  await assert.rejects(advance({ ...state, receipts: [builder, sameSession] }), /distinct native agent IDs/);
  const finished = await advance({ ...state, receipts: [builder, { ...sameSession, agentId: 'ses_review' }] });
  assert.deepEqual(finished, { status: 'finished', result: { status: 'clear', phase: 'verify', evidence: 'Checked diff' } });
});

test('OpenCode CLI dispatches read-only jobs and blocks recipes needing unavailable capabilities', async () => {
  const script = fileURLToPath(new URL('./run.mjs', import.meta.url));
  const run = spawnSync(process.execPath, [script], {
    input: JSON.stringify({ ...state, inputs: { request: state.inputs.request, snapshot: 'commit abc' } }),
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
  const { jobs } = JSON.parse(run.stdout);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].agent, 'explore');
  assert.match(jobs[0].prompt, /Inspect this change: commit abc/);

  for (const recipe of ['best-of-n', 'council', 'parallel-lanes']) {
    const result = await advance({ recipe, inputs: { lanes: [{ readOnly: false }] } });
    assert.equal(result.status, 'blocked');
    assert.match(result.reason, /OpenCode/);
    assert.equal(result.jobs, undefined);
  }
});
