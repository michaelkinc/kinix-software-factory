import { appendFileSync, readFileSync } from 'node:fs';
const kind = process.argv[2];
const input = readFileSync(0, 'utf8');
appendFileSync((process.env.KSF_SPIKE_LOG || '/tmp') + `/${kind}.jsonl`, input.trim().replace(/\n/g, ' ') + '\n');
if (kind === 'pretool') {
  const j = JSON.parse(input);
  if ((j.tool_input?.command || '').includes('FORBIDDEN')) { process.stderr.write('KSF guard: forbidden command blocked'); process.exit(2); }
}
