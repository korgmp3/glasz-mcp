/**
 * get_index tool handler (tech.md §3.2, §3.4) — MCP-BE-10.
 *
 * Fetches specs/INDEX.md from the chosen repo's default branch and returns it
 * as a header + code-fenced markdown body. All error paths return the §4.1
 * ToolError envelope.
 */

import { GitHubClient } from '../github.js';
import { err, okIndex, type ToolCallResult } from '../lib/result.js';
import { resolveRepo } from './resolve-repo.js';
import type { RepoRef } from '../types.js';

const INDEX_PATH = 'specs/INDEX.md';

export const GET_INDEX_DESCRIPTION =
  'Call this first for any cross-feature question about a project (what is ' +
  'blocked, what shipped, status overview). Returns the raw markdown of ' +
  'specs/INDEX.md for the chosen repository. specs/INDEX.md is a derived ' +
  'rollup, not authoritative on its own — for detail on a specific feature, ' +
  'follow up with get_feature.';

export interface GetIndexArgs {
  repo?: string;
}

export async function getIndex(args: GetIndexArgs, token: string | null): Promise<ToolCallResult> {
  const resolved = resolveRepo(args.repo);
  if (!resolved.ok) {
    return err(resolved.error);
  }
  const repo = resolved.data as RepoRef;

  const client = new GitHubClient({ token });

  const branch = await client.resolveDefaultBranch(repo);
  if (!branch.ok) {
    return err(branch.error);
  }

  const file = await client.fetchFile(repo, INDEX_PATH, branch.data);
  if (!file.ok) {
    return err(file.error);
  }

  if (file.data === null) {
    return err({
      code: 'index-not-found',
      message: `specs/INDEX.md not found in ${repo}. This repo may not follow the glasz spec convention.`,
      hint: 'Call get_feature with a known slug, or confirm the repo name.',
    });
  }

  return okIndex(file.data);
}
