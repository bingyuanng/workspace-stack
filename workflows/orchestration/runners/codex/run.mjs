// Native subagents are launched by the Codex parent, not this process.
import { createReceiptRunner, runCli } from '../receipt-runner.mjs';

export const advance = createReceiptRunner({
  host: 'Codex',
  roles: { worker: 'worker', reviewer: 'explorer', researcher: 'explorer' },
  formatAssignment: (label, agentType, message) => ({ label, agentType, message }),
});

await runCli(import.meta.url, advance);
