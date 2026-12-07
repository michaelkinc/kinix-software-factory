// Bundle the MCP server and hook scripts into self-contained files under dist/,
// so the plugin works straight from git without `npm install`.
import { build } from 'esbuild';

const common = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  external: ['node:*'],
  banner: { js: "import { createRequire as __ksfCreateRequire } from 'node:module'; const require = __ksfCreateRequire(import.meta.url);" },
  minify: true,
  logLevel: 'info',
};

await build({ ...common, entryPoints: { 'ksf-mcp': 'src/mcp/server.ts', 'ksf-control': 'src/control/server.ts' }, outdir: 'dist', outExtension: { '.js': '.mjs' } });
