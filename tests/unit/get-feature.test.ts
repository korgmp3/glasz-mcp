import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const resolveDefaultBranch = vi.fn();
const fetchFile = vi.fn();

vi.mock('../../src/github.js', () => ({
  GitHubClient: vi.fn().mockImplementation(() => ({
    resolveDefaultBranch,
    fetchFile,
  })),
}));

import { getFeature } from '../../src/tools/get-feature.js';
import type { ToolError } from '../../src/types.js';

function parseError(result: { content: Array<{ text: string }> }): ToolError {
  return JSON.parse(result.content[0].text) as ToolError;
}

function joinText(result: { content: Array<{ text: string }> }): string {
  return result.content.map((c) => c.text).join('\n');
}

function fileFor(path: string): { ok: true; data: { path: string; ref: string; content: string } } {
  return { ok: true, data: { path, ref: 'main', content: `body of ${path}` } };
}

describe('getFeature', () => {
  const originalRepo = process.env.GITHUB_REPO;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.GITHUB_REPO;
    resolveDefaultBranch.mockResolvedValue({ ok: true, data: 'main' });
  });

  afterEach(() => {
    if (originalRepo === undefined) delete process.env.GITHUB_REPO;
    else process.env.GITHUB_REPO = originalRepo;
  });

  it('should return all three trio files with headers when all exist', async () => {
    fetchFile.mockImplementation(async (_repo: string, p: string) => fileFor(p));

    const result = await getFeature({ repo: 'owner/repo', slug: 'intake' }, null);

    expect(result.isError).toBeUndefined();
    const text = joinText(result);
    expect(text).toMatch(/file: specs\/features\/intake\/product\.md, ref: main/);
    expect(text).toMatch(/file: specs\/features\/intake\/tech\.md, ref: main/);
    expect(text).toMatch(/file: specs\/features\/intake\/test-plan\.md, ref: main/);
  });

  it('should return a partial result with a missing marker when one file is 404', async () => {
    fetchFile.mockImplementation(async (_repo: string, p: string) =>
      p.endsWith('tech.md') ? { ok: true, data: null } : fileFor(p),
    );

    const result = await getFeature({ repo: 'owner/repo', slug: 'intake' }, null);

    expect(result.isError).toBeUndefined();
    const text = joinText(result);
    expect(text).toContain('specs/features/intake/product.md');
    expect(text).toMatch(/specs\/features\/intake\/tech\.md.*not found/);
  });

  it('should return feature-not-found with a get_index hint when all three are 404', async () => {
    fetchFile.mockResolvedValue({ ok: true, data: null });

    const result = await getFeature({ repo: 'owner/repo', slug: 'no-such' }, null);

    expect(result.isError).toBe(true);
    const error = parseError(result);
    expect(error.code).toBe('feature-not-found');
    expect((error.hint ?? '').toLowerCase()).toContain('get_index');
  });

  it('should reject an invalid slug before any GitHub call', async () => {
    const result = await getFeature({ repo: 'owner/repo', slug: 'bad slug!' }, null);

    expect(result.isError).toBe(true);
    expect(resolveDefaultBranch).not.toHaveBeenCalled();
  });

  it('should fall back to GITHUB_REPO when the repo arg is omitted', async () => {
    process.env.GITHUB_REPO = 'owner/repo';
    fetchFile.mockImplementation(async (_repo: string, p: string) => fileFor(p));

    const result = await getFeature({ slug: 'intake' }, null);

    expect(result.isError).toBeUndefined();
    expect(resolveDefaultBranch).toHaveBeenCalledWith('owner/repo');
  });

  it('should abort the whole call on a non-404 GitHub error', async () => {
    fetchFile.mockResolvedValueOnce({ ok: false, error: { code: 'token-invalid', message: 'bad' } });

    const result = await getFeature({ repo: 'owner/repo', slug: 'intake' }, null);

    expect(result.isError).toBe(true);
    expect(parseError(result).code).toBe('token-invalid');
  });
});
