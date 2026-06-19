/**
 * `login` subcommand — v1-core stub (tech.md §5.1 deferral note, §6.4).
 *
 * S2 (GitHub OAuth Device Flow) is deferred to v1.x. v1-core ships a working
 * read path (src/auth/token-store.ts); the write path lands here when S2 ships.
 *
 * v1.x slot-in: replace the body of `loginStub` with `runDeviceFlow()` and add
 * `writeToken(TokenFile)` to the token store. The bin shim already routes the
 * `login` subcommand here, so no shim change is needed.
 *
 * Diagnostics go to stderr (stdout is reserved for JSON-RPC). The command exits
 * non-zero so scripts can detect that login is not yet available.
 */
export function loginStub() {
    process.stderr.write([
        '[glasz-mcp] login is not yet implemented in v1-core.',
        '',
        'v1-core reads a GitHub token from one of:',
        '  - the GITHUB_TOKEN environment variable, or',
        '  - ~/.glasz-mcp/auth.json (created by a future `login` command).',
        '',
        'Public repositories are readable without a token. For private repos,',
        'set GITHUB_TOKEN in your MCP client config until OAuth device-flow ships.',
        '',
    ].join('\n'));
    process.exit(1);
}
