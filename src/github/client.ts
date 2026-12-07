/**
 * Thin GitHub client on top of the `gh` CLI. ksf-mcp runs on the host with the user's `gh`
 * login, so agents never hold a GitHub token (the "safe outputs" pattern).
 */
import { execFile } from 'node:child_process';

export type GhRunner = (args: string[], stdin?: string) => Promise<string>;

export const ghCli: GhRunner = (args, stdin) =>
  new Promise((resolve, reject) => {
    const child = execFile('gh', args, { maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GH_PROMPT_DISABLED: '1' } }, (err, stdout, stderr) => {
      if (err) reject(new GitHubError(`gh ${args.slice(0, 3).join(' ')} failed: ${(stderr || err.message).trim()}`));
      else resolve(stdout);
    });
    if (stdin !== undefined) child.stdin?.end(stdin);
  });

export class GitHubError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GitHubError';
  }
}

export interface RepoRef {
  owner: string;
  repo: string;
}

export class GitHub {
  readonly run: GhRunner;
  constructor(run: GhRunner = ghCli) {
    this.run = run;
  }

  async graphql<T = any>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    const out = await this.run(['api', 'graphql', '--input', '-'], JSON.stringify({ query, variables }));
    const res = JSON.parse(out);
    if (res.errors?.length) throw new GitHubError(`GraphQL: ${res.errors.map((e: any) => e.message).join('; ')}`);
    return res.data as T;
  }

  async rest<T = any>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const args = ['api', '--method', method, path, '-H', 'Accept: application/vnd.github+json'];
    if (body !== undefined) args.push('--input', '-');
    const out = await this.run(args, body === undefined ? undefined : JSON.stringify(body));
    return (out.trim() ? JSON.parse(out) : undefined) as T;
  }

  /** GET with Link-header pagination folded into one array. */
  async restAll<T = any>(path: string): Promise<T[]> {
    const out = await this.run(['api', '--paginate', '--slurp', path]);
    return (JSON.parse(out) as T[][]).flat();
  }
}
