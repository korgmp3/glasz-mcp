/**
 * Token store — read path (tech.md §5).
 *
 * Reads the stored OAuth token at server startup. The write path (device-flow
 * OAuth, S2) is deferred to v1.x and lives in `src/cli/login.ts` (stubbed).
 *
 * Priority: GITHUB_TOKEN env var > ~/.glasz-mcp/auth.json > unauthenticated.
 *
 * Never throws — errors (unreadable file, malformed JSON) are treated as
 * 'none' and logged to stderr.
 */
export interface ReadTokenResult {
    token: string | null;
    source: 'file' | 'env' | 'none';
}
export declare function authFilePath(): string;
export declare function readToken(): Promise<ReadTokenResult>;
