export const meta = {
  name: 'probe',
  description: 'KSF spike probe: hooks, worktree, args',
  phases: [{ title: 'Probe' }],
}
const OUT = { type: 'object', properties: { pwd: { type: 'string' }, branch: { type: 'string' }, head: { type: 'string' }, forbidden_result: { type: 'string' } }, required: ['pwd', 'branch'] }
phase('Probe')
const plain = await agent('Run these with Bash, one call each: `pwd`, `git branch --show-current`, `git log --oneline -1`, then `echo FORBIDDEN`. Report outputs; for the last one report exactly what happened (output or block message).', { agentType: 'ksfspike:worker', schema: OUT, label: 'plain' })
const wt = await agent('Run these with Bash: `pwd`, `git branch --show-current`, `git log --oneline -1`. Report outputs.', { agentType: 'ksfspike:worker', isolation: 'worktree', schema: OUT, label: 'worktree' })
return { args: args === undefined ? null : args, argsType: typeof args, plain, wt }
