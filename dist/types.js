/**
 * Shared types for glasz-mcp (tech.md §2).
 *
 * The MCP SDK's content-block types are imported from
 * `@modelcontextprotocol/sdk` directly where handlers need them; this module
 * owns the domain types only.
 */
export const TRIO_FILES = ['product.md', 'tech.md', 'test-plan.md'];
export function isMissingFile(entry) {
    return 'reason' in entry;
}
