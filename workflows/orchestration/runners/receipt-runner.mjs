// Shared replay for hosts whose native subagent tools are only available to the parent.
// Receipts are data: this runner does not launch agents or execute child output.
import { readFile } from 'node:fs/promises';
import { stdin, stdout } from 'node:process';
import { pathToFileURL } from 'node:url';

const recipes = new Set(['builder-verifier', 'parallel-lanes', 'best-of-n', 'council', 'specialist-reviewers', 'verbatim']);
const hasText = value => typeof value === 'string' && value.trim().length > 0;

function parseVerdict(schema, output) {
  let value;
  try { value = JSON.parse(output); } catch { return; }
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).length !== schema.required.length) return;
  for (const key of schema.required) {
    if (!Object.hasOwn(value, key)) return;
    const rule = schema.properties[key];
    if (rule.enum ? !rule.enum.includes(value[key]) : rule.type !== 'string' || typeof value[key] !== 'string') return;
  }
  return value;
}

export function createReceiptRunner({ host, roles, formatAssignment }) {
  function assignment(job) {
    if (!Object.hasOwn(roles, job.agent)) throw new Error(`Unsupported ${host} role: ${job.agent}`);
    if (job.context !== 'fresh' || job.worktree || job.model !== undefined || job.gate) {
      throw new Error(`${host} adapter requires fresh context and does not support isolated worktrees, explicit model pins, or host gates.`);
    }
    const rules = ['Do not spawn agents, commit, push, or publish.'];
    if (job.agent !== 'worker') rules.push('Inspect without editing files.');
    if (job.outputSchema) rules.push(`Return only a JSON object matching ${JSON.stringify(job.outputSchema)}.`);
    // Keep the recipe's task, including verbatim request text, unchanged.
    return { key: job.key, ...formatAssignment(job.label, roles[job.agent], `${rules.join('\n')}\n\n${job.task}`) };
  }

  return async function advance({ recipe, inputs, receipts = [] }) {
    if (!recipes.has(recipe)) throw new Error('Unknown recipe.');
    if (!Array.isArray(receipts)) throw new Error('Expected an array of receipts.');
    if (recipe === 'best-of-n' || recipe === 'council') {
      return { status: 'blocked', reason: `Best of N requires isolated worktrees and a host scorer; Council and Super Team require explicit model pins. This ${host} adapter does not support those capabilities.` };
    }
    if (recipe === 'parallel-lanes' && Array.isArray(inputs?.lanes) && inputs.lanes.some(lane => lane?.readOnly !== true)) {
      return { status: 'blocked', reason: `${host} parallel lanes currently support read-only assignments only. Writing lanes require isolated worktrees.` };
    }

    const byKey = new Map(), used = new Set(), agentIds = new Set();
    for (const receipt of receipts) {
      if (!hasText(receipt?.key) || byKey.has(receipt.key) || typeof receipt.ok !== 'boolean'
        || (receipt.agentId !== undefined && (!hasText(receipt.agentId) || agentIds.has(receipt.agentId)))
        || (receipt.ok && (!hasText(receipt.agentId) || typeof receipt.output !== 'string'))
        || (!receipt.ok && !hasText(receipt.error))) {
        throw new Error('Invalid receipt: use unique recipe keys, distinct native agent IDs, and completed output or a failure reason.');
      }
      byKey.set(receipt.key, receipt);
      if (receipt.agentId !== undefined) agentIds.add(receipt.agentId);
    }

    const source = await readFile(new URL(`../recipes/${recipe}.js`, import.meta.url), 'utf8');
    const execute = new Function('args', 'runs', `return (async () => {\n${source}\n})();`);
    const pause = Symbol('pending');
    let pending;
    async function batch(jobs) {
      const assignments = jobs.map(assignment); // Check the entire batch before offering any jobs.
      pending = assignments.filter(({ key }) => !byKey.has(key));
      for (const { key } of assignments) if (byKey.has(key)) used.add(key);
      if (pending.length) throw pause;
      return jobs.map(job => {
        const { key, agentId: runId, ok, output, error } = byKey.get(job.key);
        const structuredOutput = ok && job.outputSchema ? parseVerdict(job.outputSchema, output) : undefined;
        const valid = ok && (!job.outputSchema || structuredOutput !== undefined);
        return {
          key, runId, ok: valid, artifactPaths: [], output: valid && !job.outputSchema ? output : '',
          ...(valid ? { structuredOutput } : { error: error ?? 'Invalid structured verdict' }),
        };
      });
    }

    let response;
    try {
      const result = await execute(inputs, { run: async (key, job) => (await batch([{ ...job, key }]))[0], all: batch });
      response = { status: 'finished', result };
    } catch (error) {
      if (error !== pause) throw error;
      response = { status: 'dispatch', jobs: pending };
    }
    if (used.size !== byKey.size) throw new Error('Receipt does not belong to a reached job in this recipe.');
    return response;
  };
}

export async function runCli(entryUrl, advance) {
  if (!process.argv[1] || pathToFileURL(process.argv[1]).href !== entryUrl) return;
  try {
    let input = '';
    stdin.setEncoding('utf8');
    for await (const chunk of stdin) input += chunk;
    stdout.write(`${JSON.stringify(await advance(JSON.parse(input)))}\n`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
