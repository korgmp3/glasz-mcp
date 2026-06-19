/**
 * get_feature tool handler (tech.md §3.2, §3.4) — MCP-BE-11.
 *
 * Fetches the trio (product.md, tech.md, test-plan.md) for one feature folder.
 * A missing file is reported as a missing marker rather than failing the call;
 * only when all three are missing does the call return feature-not-found.
 */
import { type ToolCallResult } from '../lib/result.js';
export declare const GET_FEATURE_DESCRIPTION: string;
export interface GetFeatureArgs {
    repo?: string;
    slug?: string;
}
export declare function getFeature(args: GetFeatureArgs, token: string | null): Promise<ToolCallResult>;
