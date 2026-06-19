/**
 * MCP server setup (tech.md §3, §6.4) — MCP-BE-9.
 *
 * Builds the McpServer with the tools capability + instructions, registers the
 * v1-core tool catalog (get_index + get_feature only — list_repos is deferred),
 * wires the StdioServerTransport, and writes the startup diagnostic to stderr.
 *
 * The StdioServerTransport is the single transport-swap point for the v2 HTTP
 * deployment (tech.md §10). Nothing else in this file is transport-aware.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
export declare function buildServer(token: string | null): Promise<McpServer>;
export declare function serve(): Promise<void>;
