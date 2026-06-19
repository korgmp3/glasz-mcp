/**
 * Shared default-repo resolution (tech.md §3.4).
 *
 * Resolves the effective `repo` from the tool argument, falling back to the
 * GITHUB_REPO env var. Validates the resolved value against the owner/name
 * regex. Returns a ToolError on `no-repo-default` or a malformed value.
 */
import type { RepoRef, ToolResult } from '../types.js';
export declare function resolveRepo(repoArg: string | undefined): ToolResult<RepoRef>;
