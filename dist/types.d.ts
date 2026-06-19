/**
 * Shared types for glasz-mcp (tech.md §2).
 *
 * The MCP SDK's content-block types are imported from
 * `@modelcontextprotocol/sdk` directly where handlers need them; this module
 * owns the domain types only.
 */
export type RepoRef = `${string}/${string}`;
export interface RepoRecord {
    owner: string;
    name: string;
    full_name: RepoRef;
    default_branch: string;
}
export type TrioFile = 'product.md' | 'tech.md' | 'test-plan.md';
export declare const TRIO_FILES: readonly TrioFile[];
export interface FileBody {
    path: string;
    ref: string;
    content: string;
}
export interface MissingFile {
    path: string;
    reason: 'not-found';
}
export declare function isMissingFile(entry: FileBody | MissingFile): entry is MissingFile;
export type ToolErrorCode = 'no-token' | 'token-invalid' | 'repo-not-found' | 'index-not-found' | 'feature-not-found' | 'sso-required' | 'rate-limited' | 'search-truncated' | 'no-repo-default' | 'github-error';
export interface ToolError {
    code: ToolErrorCode;
    message: string;
    hint?: string;
}
export type ToolResult<T> = {
    ok: true;
    data: T;
} | {
    ok: false;
    error: ToolError;
};
export interface GetIndexResult {
    file: FileBody;
}
export interface GetFeatureResult {
    repo: RepoRef;
    slug: string;
    files: Array<FileBody | MissingFile>;
}
export interface TokenFile {
    access_token: string;
    token_type: 'bearer';
    scope: string;
    login: string;
    created_at: string;
}
