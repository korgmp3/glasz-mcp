/**
 * GitHub client wrapper (tech.md §1, §4.1).
 *
 * Owns: Octokit construction (with the GITHUB_API_BASE_URL test hook),
 * default-branch resolution, base64 decode of the Contents API response, and
 * mapping GitHub HTTP errors to the ToolError envelope (§4.1).
 *
 * Returns `ToolResult<T>` — never throws to the handlers.
 */

import { Octokit } from '@octokit/rest';
import type { FileBody, RepoRef, ToolError, ToolErrorCode, ToolResult } from './types.js';

// Integration-test gate: redirect all Octokit calls to a local fixture server
// when GITHUB_API_BASE_URL is set; otherwise hit the real GitHub REST API.
const BASE = process.env.GITHUB_API_BASE_URL ?? 'https://api.github.com';

export interface GitHubClientOptions {
  token: string | null;
  baseUrl?: string;
}

export class GitHubClient {
  private readonly octokit: Octokit;

  constructor(options: GitHubClientOptions) {
    this.octokit = new Octokit({
      baseUrl: options.baseUrl ?? BASE,
      auth: options.token ?? undefined,
    });
  }

  /**
   * Resolve the repository's default branch via GET /repos/{owner}/{repo}.
   * Returns `repo-not-found` on 404.
   */
  async resolveDefaultBranch(repo: RepoRef): Promise<ToolResult<string>> {
    const { owner, name } = splitRepo(repo);
    try {
      const res = await this.octokit.repos.get({ owner, repo: name });
      return { ok: true, data: res.data.default_branch };
    } catch (error) {
      return { ok: false, error: mapGitHubError(error, { repo }) };
    }
  }

  /**
   * Fetch one file via GET /repos/{owner}/{repo}/contents/{path}?ref=.
   *
   * Returns:
   *   { ok: true, data: FileBody }   on 200 (base64-decoded)
   *   { ok: true, data: null }       on 404 (caller decides if this is fatal)
   *   { ok: false, error }           on any other GitHub error
   */
  async fetchFile(repo: RepoRef, filePath: string, ref: string): Promise<ToolResult<FileBody | null>> {
    const { owner, name } = splitRepo(repo);
    try {
      const res = await this.octokit.repos.getContent({
        owner,
        repo: name,
        path: filePath,
        ref,
      });

      const data = res.data;
      if (Array.isArray(data) || data.type !== 'file' || typeof data.content !== 'string') {
        // A directory or a non-file entry where a file was expected.
        return { ok: true, data: null };
      }

      const content = Buffer.from(data.content, 'base64').toString('utf-8');
      return { ok: true, data: { path: filePath, ref, content } };
    } catch (error) {
      if (isStatus(error, 404)) {
        return { ok: true, data: null };
      }
      return { ok: false, error: mapGitHubError(error, { repo }) };
    }
  }
}

export function splitRepo(repo: RepoRef): { owner: string; name: string } {
  const slash = repo.indexOf('/');
  return { owner: repo.slice(0, slash), name: repo.slice(slash + 1) };
}

function isStatus(error: unknown, status: number): boolean {
  return typeof error === 'object' && error !== null && (error as { status?: number }).status === status;
}

interface GitHubErrorLike {
  status?: number;
  message?: string;
  response?: {
    headers?: Record<string, string | undefined>;
    data?: { message?: string };
  };
}

/**
 * Map a GitHub HTTP error to a ToolError (tech.md §4.1).
 */
export function mapGitHubError(error: unknown, ctx: { repo?: RepoRef }): ToolError {
  const e = (typeof error === 'object' && error !== null ? error : {}) as GitHubErrorLike;
  const status = e.status;
  const repo = ctx.repo ?? '(unknown repo)';

  if (status === 401) {
    return build('token-invalid', 'GitHub token is invalid or expired. Run: npx github:quintegro/glasz-mcp login', 'If you recently revoked the token, run login again.');
  }

  if (status === 404) {
    return build('repo-not-found', `Repository ${repo} not found or not accessible.`, 'Check the owner/name spelling. If private, sign in with the correct account.');
  }

  if (status === 403) {
    const remaining = e.response?.headers?.['x-ratelimit-remaining'];
    if (remaining === '0') {
      const resetEpoch = e.response?.headers?.['x-ratelimit-reset'];
      const resetIso = resetEpoch
        ? new Date(Number(resetEpoch) * 1000).toISOString()
        : 'an unknown time';
      return build('rate-limited', `GitHub API rate limit reached. Resets at ${resetIso}.`, 'Wait until the reset time and retry. Signing in raises the limit to 5,000 req/h.');
    }
    return build('github-error', `GitHub API error 403: ${e.message ?? 'Forbidden'}`, 'May be a transient GitHub outage. Retry once; if it persists, check https://githubstatus.com.');
  }

  if (status === 422) {
    const org = ctx.repo ? splitRepo(ctx.repo).owner : 'the organization';
    return build('sso-required', `GitHub requires SSO authorization for org ${org}. Visit https://github.com/settings/tokens to authorize.`, 'After authorizing, retry this tool call.');
  }

  const statusText = status ?? 'unknown';
  const body = e.response?.data?.message ?? e.message ?? '';
  return build('github-error', `GitHub API error ${statusText}: ${body}`.trim(), 'May be a transient GitHub outage. Retry once; if it persists, check https://githubstatus.com.');
}

function build(code: ToolErrorCode, message: string, hint?: string): ToolError {
  return hint ? { code, message, hint } : { code, message };
}
