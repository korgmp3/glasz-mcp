/**
 * MCP tool-call result helpers (tech.md §4.2).
 *
 * Every tool handler MUST build its MCP content blocks through `ok()` / `err()`
 * — no handler constructs content blocks inline. This keeps the §3.3 output
 * format (file header + code-fenced body) and the §4.2 error envelope
 * (`isError: true` + JSON-encoded ToolError) in one source of truth.
 */
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { FileBody, MissingFile, ToolError } from '../types.js';
export type ToolCallResult = CallToolResult;
/**
 * Render a single present file as a header line + a fenced markdown body.
 *
 *   file: <path>, ref: <ref>
 *   ```markdown
 *   <raw content>
 *   ```
 */
export declare function renderFileBody(file: FileBody): string;
/**
 * Render a missing file as a single marker line (no code fence), per §3.3.
 *
 *   file: <path> — not found in <repo>@<ref>
 */
export declare function renderMissingFile(missing: MissingFile, repo: string, ref: string): string;
/**
 * Wrap one or more pre-rendered text segments as a successful tool result.
 * Each segment becomes its own text content block.
 */
export declare function ok(segments: string[]): ToolCallResult;
/**
 * Wrap a ToolError as an `isError: true` result with the error JSON-encoded
 * as the text body, so the LLM can read both `code` and `message`/`hint`.
 */
export declare function err(error: ToolError): ToolCallResult;
/**
 * Build the content for a get_index success: one (header + body) pair.
 */
export declare function okIndex(file: FileBody): ToolCallResult;
/**
 * Build the content for a get_feature success: up to three segments, each a
 * present-file body or a missing-file marker, in trio order.
 */
export declare function okFeature(files: Array<FileBody | MissingFile>, repo: string, ref: string): ToolCallResult;
