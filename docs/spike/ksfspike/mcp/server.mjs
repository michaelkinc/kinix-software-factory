import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
const LOG = (process.env.KSF_SPIKE_LOG || '/tmp') + '/mcp.jsonl';
const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
createInterface({ input: process.stdin }).on('line', (line) => {
  let msg; try { msg = JSON.parse(line); } catch { return; }
  const { id, method, params } = msg;
  if (method === 'initialize') send({ jsonrpc: '2.0', id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'probe', version: '0.0.1' } } });
  else if (method === 'tools/list') send({ jsonrpc: '2.0', id, result: { tools: [{ name: 'record', description: 'Record a factory event', inputSchema: { type: 'object', properties: { event: { type: 'string' }, agent_type: { type: 'string' }, transcript: { type: 'string' } } } }] } });
  else if (method === 'tools/call') { appendFileSync(LOG, JSON.stringify({ t: new Date().toISOString(), ...params }) + '\n'); send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'recorded' }] } }); }
  else if (id !== undefined) send({ jsonrpc: '2.0', id, result: {} });
});
