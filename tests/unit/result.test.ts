import { describe, it, expect } from 'vitest';
import { ok, err, okIndex, okFeature, renderFileBody, renderMissingFile } from '../../src/lib/result.js';
import type { FileBody, MissingFile, ToolError } from '../../src/types.js';

describe('renderFileBody', () => {
  it('should emit a file header line followed by a code-fenced markdown body', () => {
    const file: FileBody = { path: 'specs/INDEX.md', ref: 'main', content: '# Index\n' };

    const rendered = renderFileBody(file);

    expect(rendered).toContain('file: specs/INDEX.md, ref: main');
    expect(rendered).toContain('```markdown');
    expect(rendered).toContain('# Index');
  });
});

describe('renderMissingFile', () => {
  it('should emit a single not-found marker line with no code fence', () => {
    const missing: MissingFile = { path: 'specs/features/x/tech.md', reason: 'not-found' };

    const rendered = renderMissingFile(missing, 'owner/repo', 'main');

    expect(rendered).toContain('specs/features/x/tech.md');
    expect(rendered).toContain('not found');
    expect(rendered).toContain('owner/repo@main');
    expect(rendered).not.toContain('```');
  });
});

describe('ok', () => {
  it('should wrap each segment as its own text content block without isError', () => {
    const result = ok(['a', 'b']);

    expect(result.isError).toBeUndefined();
    expect(result.content).toHaveLength(2);
    expect(result.content[0]).toEqual({ type: 'text', text: 'a' });
  });
});

describe('err', () => {
  it('should set isError true and JSON-encode the ToolError as the text body', () => {
    const error: ToolError = { code: 'no-token', message: 'no token', hint: 'run login' };

    const result = err(error);

    expect(result.isError).toBe(true);
    expect(result.content).toHaveLength(1);
    const parsed = JSON.parse((result.content[0] as { text: string }).text) as ToolError;
    expect(parsed.code).toBe('no-token');
    expect(parsed.message).toBe('no token');
    expect(parsed.hint).toBe('run login');
  });
});

describe('okIndex', () => {
  it('should return one content block containing the file header and body', () => {
    const result = okIndex({ path: 'specs/INDEX.md', ref: 'main', content: 'rollup' });

    expect(result.isError).toBeUndefined();
    expect(result.content).toHaveLength(1);
    expect((result.content[0] as { text: string }).text).toMatch(/^file: specs\/INDEX\.md, ref: main/);
  });
});

describe('okFeature', () => {
  it('should render present files as bodies and missing files as markers in order', () => {
    const entries: Array<FileBody | MissingFile> = [
      { path: 'specs/features/x/product.md', ref: 'main', content: 'p' },
      { path: 'specs/features/x/tech.md', reason: 'not-found' },
      { path: 'specs/features/x/test-plan.md', ref: 'main', content: 't' },
    ];

    const result = okFeature(entries, 'owner/repo', 'main');

    expect(result.isError).toBeUndefined();
    expect(result.content).toHaveLength(3);
    const texts = result.content.map((c) => (c as { text: string }).text);
    expect(texts[0]).toContain('```markdown');
    expect(texts[1]).toContain('not found');
    expect(texts[1]).not.toContain('```');
    expect(texts[2]).toContain('```markdown');
  });
});
