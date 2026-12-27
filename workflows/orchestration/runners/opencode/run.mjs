// The OpenCode parent dispatches these jobs using its native task or subagent tool.
import { createReceiptRunner, runCli } from '../receipt-runner.mjs';

export const advance = createReceiptRunner({
  host: 'OpenCode',
  roles: { worker: 'general', reviewer: 'explore', researcher: 'explore' },
  formatAssignment: (description, agent, prompt) => ({ description, agent, prompt }),
});

await runCli(import.meta.url, advance);
