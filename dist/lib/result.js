/**
 * MCP tool-call result helpers (tech.md §4.2).
 *
 * Every tool handler MUST build its MCP content blocks through `ok()` / `err()`
 * — no handler constructs content blocks inline. This keeps the §3.3 output
 * format (file header + code-fenced body) and the §4.2 error envelope
 * (`isError: true` + JSON-encoded ToolError) in one source of truth.
 */
import { isMissingFile } from '../types.js';
/**
 * Render a single present file as a header line + a fenced markdown body.
 *
 *   file: <path>, ref: <ref>
 *   ```markdown
 *   <raw content>
 *   ```
 */
export function renderFileBody(file) {
    const header = `file: ${file.path}, ref: ${file.ref}`;
    return `${header}\n\`\`\`markdown\n${file.content}\n\`\`\``;
}
/**
 * Render a missing file as a single marker line (no code fence), per §3.3.
 *
 *   file: <path> — not found in <repo>@<ref>
 */
export function renderMissingFile(missing, repo, ref) {
    return `file: ${missing.path} — not found in ${repo}@${ref}`;
}
/**
 * Wrap one or more pre-rendered text segments as a successful tool result.
 * Each segment becomes its own text content block.
 */
export function ok(segments) {
    return {
        content: segments.map((text) => ({ type: 'text', text })),
    };
}
/**
 * Wrap a ToolError as an `isError: true` result with the error JSON-encoded
 * as the text body, so the LLM can read both `code` and `message`/`hint`.
 */
export function err(error) {
    return {
        content: [{ type: 'text', text: JSON.stringify(error) }],
        isError: true,
    };
}
/**
 * Build the content for a get_index success: one (header + body) pair.
 */
export function okIndex(file) {
    return ok([renderFileBody(file)]);
}
/**
 * Build the content for a get_feature success: up to three segments, each a
 * present-file body or a missing-file marker, in trio order.
 */
export function okFeature(files, repo, ref) {
    const segments = files.map((entry) => isMissingFile(entry) ? renderMissingFile(entry, repo, ref) : renderFileBody(entry));
    return ok(segments);
}
