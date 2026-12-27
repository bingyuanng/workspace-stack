// Standalone fallback when the Pi parent does not have the pi-subagents extension.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createReceiptRunner, runCli } from '../receipt-runner.mjs';

const exec = promisify(execFile);
const advance = createReceiptRunner({
  host: 'Pi CLI',
  roles: { worker: 'worker', reviewer: 'reviewer', researcher: 'researcher' },
  formatAssignment: (_label, _role, prompt) => ({ prompt }),
});

function parseSession(stdout) {
  let agentId, answer, aborted;
  for (const line of stdout.split('\n')) {
    if (!line.trim()) continue;
    const event = JSON.parse(line);
    if (event.type === 'session') {
      if (agentId || typeof event.id !== 'string' || !event.id.trim()) throw new Error('Invalid Pi session header');
      agentId = event.id;
    }
    if (event.type === 'message_end' && event.message?.role === 'assistant') answer = event.message;
    if (event.type === 'agent_settled') aborted = event.aborted;
  }
  const output = Array.isArray(answer?.content)
    ? answer.content.filter(block => block.type === 'text' && typeof block.text === 'string').map(block => block.text).join('\n')
    : '';
  if (!agentId || aborted || answer?.stopReason !== 'stop' || !output.trim()) {
    return { agentId, ok: false, error: 'Pi did not return a completed final answer.' };
  }
  return { agentId, ok: true, output };
}

async function runJob({ key, prompt }) {
  const flags = ['--print', '--mode', 'json', '--no-session', '--no-extensions', '--no-mcp', '--no-skills', '--no-approve'];
  // Do not invoke a shell; preserve the assignment as one literal argument.
  const turn = exec('pi', [...flags, '--', prompt], { maxBuffer: 32 * 1024 * 1024 });
  turn.child.stdin.end();
  let stdout;
  try {
    ({ stdout } = await turn);
  } catch (error) {
    const message = error.code === 'ENOENT' ? 'Pi CLI was not found on PATH.'
      : error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'Pi CLI output exceeded the limit.'
      : `Pi CLI did not complete successfully (${error.code ?? error.signal ?? 'unknown error'}). Check model and authentication settings.`;
    // Do not return execFile's error.message or stderr; they can contain the brief or secrets.
    return { key, ok: false, error: message };
  }
  try {
    return { key, ...parseSession(stdout) };
  } catch {
    return { key, ok: false, error: 'Pi CLI returned invalid JSON events.' };
  }
}

export async function run({ recipe, inputs }) {
  const receipts = [];
  for (;;) {
    const next = await advance({ recipe, inputs, receipts });
    if (next.status !== 'dispatch') {
      if (!receipts.length) return next;
      return { ...next, children: receipts.map(({ key, agentId, ok, error }) => ({ key, runId: agentId, ok, error })) };
    }
    // Keep fan-out bounded. The recipe still gets results in its own job order.
    for (let i = 0; i < next.jobs.length; i += 3) {
      receipts.push(...await Promise.all(next.jobs.slice(i, i + 3).map(runJob)));
    }
  }
}

await runCli(import.meta.url, run);
