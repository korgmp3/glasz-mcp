/**
 * Shared default-repo resolution (tech.md §3.4).
 *
 * Resolves the effective `repo` from the tool argument, falling back to the
 * GITHUB_REPO env var. Validates the resolved value against the owner/name
 * regex. Returns a ToolError on `no-repo-default` or a malformed value.
 */

import type { RepoRef, ToolError, ToolResult } from '../types.js';

const REPO_PATTERN = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

export function resolveRepo(repoArg: string | undefined): ToolResult<RepoRef> {
  const fromArg = repoArg && repoArg.trim() !== '' ? repoArg.trim() : undefined;
  const fromEnv = process.env.GITHUB_REPO && process.env.GITHUB_REPO.trim() !== ''
    ? process.env.GITHUB_REPO.trim()
    : undefined;

  const repo = fromArg ?? fromEnv;

  if (!repo) {
    const error: ToolError = {
      code: 'no-repo-default',
      message:
        'No repository specified and GITHUB_REPO environment variable is not set.',
      hint: 'Pass a repo argument shaped owner/name, or set GITHUB_REPO in your MCP client config.',
    };
    return { ok: false, error };
  }

  if (!REPO_PATTERN.test(repo)) {
    const error: ToolError = {
      code: 'github-error',
      message: `Repository "${repo}" is not shaped "owner/name".`,
      hint: 'Pass a repo argument shaped owner/name, e.g. quintegro/glasz.',
    };
    return { ok: false, error };
  }

  return { ok: true, data: repo as RepoRef };
}
