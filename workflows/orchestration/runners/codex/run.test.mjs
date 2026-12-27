import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { advance } from './run.mjs';

const buildRun = { recipe: 'builder-verifier', inputs: { request: 'Fix pagination', scope: 'Edit api/ and run npm test' } };
const receipt = (key, agentId, verdict) => ({ key, agentId, ok: true, output: JSON.stringify(verdict) });
const built = receipt('build', 'worker-1', { status: 'implemented', evidence: 'Private builder-only report' });

function reviewRun(angles = ['Correctness', 'Tests']) {
  return { recipe: 'specialist-reviewers', inputs: { request: 'Review pagination', snapshot: 'commit 0123456', angles } };
}

test('replays the shared recipe and dispatches a fresh verifier without the builder report', async () => {
  const start = await advance(buildRun);
  assert.equal(start.status, 'dispatch');
  assert.deepEqual(start.jobs.map(({ key, agentType }) => [key, agentType]), [['build', 'worker']]);
  const next = await advance({ ...buildRun, receipts: [built] });
  assert.equal(next.status, 'dispatch');
  assert.deepEqual(next.jobs.map(({ key, agentType }) => [key, agentType]), [['verify', 'explorer']]);
  assert.match(next.jobs[0].message, /Fix pagination/);
  assert.doesNotMatch(next.jobs[0].message, /Private builder-only report/);
  const verifier = receipt('verify', 'reviewer-1', { status: 'clear', evidence: 'Checked pagination and tests' });
  assert.deepEqual(await advance({ ...buildRun, receipts: [built, verifier] }), {
    status: 'finished', result: { phase: 'verify', status: 'clear', evidence: 'Checked pagination and tests' },
  });
});

test('does not accept a failed or malformed build as implemented', async () => {
  for (const failed of [
    { key: 'build', ok: false, error: 'Spawn failed' },
    { ...built, output: 'not JSON' },
    { ...built, output: '{"status":"clear","evidence":"No edits"}' },
    { ...built, output: '{"status":"implemented","evidence":"Changed files","extra":true}' },
  ]) {
    const result = await advance({ ...buildRun, receipts: [failed] });
    assert.equal(result.status, 'finished');
    assert.equal(result.result.status, 'blocked');
    assert.equal(result.result.phase, 'build');
  }
});

test('dispatches distinct specialist jobs and keeps partial receipts without repeating work', async () => {
  const run = reviewRun();
  const first = await advance(run);
  assert.deepEqual(first.jobs.map(job => job.key), ['review-1', 'review-2']);
  const a = receipt('review-1', 'explorer-1', { status: 'clear', findings: '' });
  const b = receipt('review-2', 'explorer-2', { status: 'fixes-needed', findings: 'Empty page case missing' });
  assert.deepEqual((await advance({ ...run, receipts: [b] })).jobs.map(job => job.key), ['review-1']);
  const final = await advance({ ...run, receipts: [b, a] });
  assert.equal(final.result.status, 'fixes-needed');
  assert.deepEqual(final.result.reviews.map(review => review.runId), ['explorer-1', 'explorer-2']);
});

test('rejects duplicate agents, duplicate job receipts, and results for unreached jobs', async () => {
  const a = receipt('review-1', 'a', { status: 'clear', findings: '' });
  await assert.rejects(advance({ ...reviewRun(), receipts: [a, { ...a, key: 'review-2' }] }), /distinct native agent IDs/);
  await assert.rejects(advance({ ...reviewRun(), receipts: [a, { ...a, agentId: 'b' }] }), /unique recipe keys/);
  await assert.rejects(advance({ ...buildRun, receipts: [receipt('verify', 'a', { status: 'clear', evidence: 'Claimed check' })] }), /reached job/);
});

test('allows read-only lanes and blocks unsupported capabilities before dispatch', async () => {
  const inputs = { request: 'Review the API', lanes: ['caller', 'server'].map(name => ({ name, task: 'trace', check: 'cite code', readOnly: true })) };
  assert.equal((await advance({ recipe: 'parallel-lanes', inputs })).jobs.length, 2);
  inputs.lanes[0].readOnly = false;
  for (const recipe of ['parallel-lanes', 'best-of-n', 'council']) {
    const result = await advance({ recipe, inputs });
    assert.equal(result.status, 'blocked');
    assert.equal(result.jobs, undefined);
  }
});

test('CLI preserves verbatim handoff bytes in the native assignment', () => {
  const request = '  Keep ${placeholders}, `quotes`, and $(payload).\n\n  ';
  const script = fileURLToPath(new URL('./run.mjs', import.meta.url));
  const run = spawnSync(process.execPath, [script], {
    input: JSON.stringify({ recipe: 'verbatim', inputs: { request, attachmentPaths: ['/tmp/input notes'] } }), encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
  const { jobs } = JSON.parse(run.stdout);
  assert.ok(jobs[0].message.includes(`Original request begins:\n${request}\nOriginal request ends.`));
  assert.ok(jobs[0].message.includes('/tmp/input notes'));
});
