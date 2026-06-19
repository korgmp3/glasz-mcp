/**
 * get_index tool handler (tech.md §3.2, §3.4) — MCP-BE-10.
 *
 * Fetches specs/INDEX.md from the chosen repo's default branch and returns it
 * as a header + code-fenced markdown body. All error paths return the §4.1
 * ToolError envelope.
 */
import { type ToolCallResult } from '../lib/result.js';
export declare const GET_INDEX_DESCRIPTION: string;
export interface GetIndexArgs {
    repo?: string;
}
export declare function getIndex(args: GetIndexArgs, token: string | null): Promise<ToolCallResult>;
