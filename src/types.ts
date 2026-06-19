/**
 * Shared types for glasz-mcp (tech.md §2).
 *
 * The MCP SDK's content-block types are imported from
 * `@modelcontextprotocol/sdk` directly where handlers need them; this module
 * owns the domain types only.
 */

// Repository identity --------------------------------------------------------

export type RepoRef = `${string}/${string}`; // "owner/name"

export interface RepoRecord {
  owner: string;
  name: string;
  full_name: RepoRef;
  default_branch: string; // resolved via GET /repos/{o}/{r}
}

// Trio shape -----------------------------------------------------------------

export type TrioFile = 'product.md' | 'tech.md' | 'test-plan.md';

export const TRIO_FILES: readonly TrioFile[] = ['product.md', 'tech.md', 'test-plan.md'];

export interface FileBody {
  path: string; // e.g. "specs/features/intake/product.md"
  ref: string; // resolved branch name
  content: string; // raw markdown (utf-8 decoded)
}

export interface MissingFile {
  path: string;
  reason: 'not-found'; // 404 from Contents API
}

export function isMissingFile(entry: FileBody | MissingFile): entry is MissingFile {
  return 'reason' in entry;
}

// Tool error envelope --------------------------------------------------------

export type ToolErrorCode =
  | 'no-token' // ~/.glasz-mcp/auth.json missing or unreadable
  | 'token-invalid' // 401 from GitHub
  | 'repo-not-found' // 404 on GET /repos/...
  | 'index-not-found' // 404 on specs/INDEX.md
  | 'feature-not-found' // 404 on all three trio files
  | 'sso-required' // 422 from GitHub on SSO-enforced org
  | 'rate-limited' // 403 with x-ratelimit-remaining: 0
  | 'search-truncated' // not an error per se; surfaced as flag
  | 'no-repo-default' // repo arg omitted and no GITHUB_REPO env
  | 'github-error'; // any other unhandled GitHub error

export interface ToolError {
  code: ToolErrorCode;
  message: string; // human-readable, ready to surface to user
  hint?: string; // optional next-step suggestion for the LLM
}

// Tool result envelopes (discriminated unions) -------------------------------

export type ToolResult<T> = { ok: true; data: T } | { ok: false; error: ToolError };

export interface GetIndexResult {
  file: FileBody; // specs/INDEX.md
}

export interface GetFeatureResult {
  repo: RepoRef;
  slug: string;
  files: Array<FileBody | MissingFile>; // 1..3 entries, ordered product/tech/test-plan
}

// Auth token file ------------------------------------------------------------

export interface TokenFile {
  access_token: string; // GitHub OAuth user token
  token_type: 'bearer';
  scope: string; // expected to include "repo"
  login: string; // GitHub login captured at sign-in time
  created_at: string; // ISO8601, set by login command
}
