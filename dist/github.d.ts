/**
 * GitHub client wrapper (tech.md §1, §4.1).
 *
 * Owns: Octokit construction (with the GITHUB_API_BASE_URL test hook),
 * default-branch resolution, base64 decode of the Contents API response, and
 * mapping GitHub HTTP errors to the ToolError envelope (§4.1).
 *
 * Returns `ToolResult<T>` — never throws to the handlers.
 */
import type { FileBody, RepoRef, ToolError, ToolResult } from './types.js';
export interface GitHubClientOptions {
    token: string | null;
    baseUrl?: string;
}
export declare class GitHubClient {
    private readonly octokit;
    constructor(options: GitHubClientOptions);
    /**
     * Resolve the repository's default branch via GET /repos/{owner}/{repo}.
     * Returns `repo-not-found` on 404.
     */
    resolveDefaultBranch(repo: RepoRef): Promise<ToolResult<string>>;
    /**
     * Fetch one file via GET /repos/{owner}/{repo}/contents/{path}?ref=.
     *
     * Returns:
     *   { ok: true, data: FileBody }   on 200 (base64-decoded)
     *   { ok: true, data: null }       on 404 (caller decides if this is fatal)
     *   { ok: false, error }           on any other GitHub error
     */
    fetchFile(repo: RepoRef, filePath: string, ref: string): Promise<ToolResult<FileBody | null>>;
}
export declare function splitRepo(repo: RepoRef): {
    owner: string;
    name: string;
};
/**
 * Map a GitHub HTTP error to a ToolError (tech.md §4.1).
 */
export declare function mapGitHubError(error: unknown, ctx: {
    repo?: RepoRef;
}): ToolError;
