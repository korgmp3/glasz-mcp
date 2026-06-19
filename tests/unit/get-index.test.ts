import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const resolveDefaultBranch = vi.fn();
const fetchFile = vi.fn();

vi.mock('../../src/github.js', () => ({
  GitHubClient: vi.fn().mockImplementation(() => ({
    resolveDefaultBranch,
    fetchFile,
  })),
}));

import { getIndex } from '../../src/tools/get-index.js';
import type { ToolError } from '../../src/types.js';

function parseError(result: { content: Array<{ text: string }> }): ToolError {
  return JSON.parse(result.content[0].text) as ToolError;
}

describe('getIndex', () => {
  const originalRepo = process.env.GITHUB_REPO;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.GITHUB_REPO;
  });

  afterEach(() => {
    if (originalRepo === undefined) delete process.env.GITHUB_REPO;
    else process.env.GITHUB_REPO = originalRepo;
  });

  it('should return the INDEX body with a file header when repo arg is present', async () => {
    resolveDefaultBranch.mockResolvedValue({ ok: true, data: 'main' });
    fetchFile.mockResolvedValue({ ok: true, data: { path: 'specs/INDEX.md', ref: 'main', content: '# rollup' } });

    const result = await getIndex({ repo: 'owner/repo' }, null);

    expect(result.isError).toBeUndefined();
    expect((result.content[0] as { text: string }).text).toMatch(/^file: specs\/INDEX\.md, ref: main/);
  });

  it('should fall back to GITHUB_REPO when the repo arg is omitted', async () => {
    process.env.GITHUB_REPO = 'owner/repo';
    resolveDefaultBranch.mockResolvedValue({ ok: true, data: 'main' });
    fetchFile.mockResolvedValue({ ok: true, data: { path: 'specs/INDEX.md', ref: 'main', content: 'x' } });

    const result = await getIndex({}, null);

    expect(result.isError).toBeUndefined();
    expect(resolveDefaultBranch).toHaveBeenCalledWith('owner/repo');
  });

  it('should return no-repo-default when neither arg nor env is set', async () => {
    const result = await getIndex({}, null);

    expect(result.isError).toBe(true);
    expect(parseError(result).code).toBe('no-repo-default');
    expect(resolveDefaultBranch).not.toHaveBeenCalled();
  });

  it('should return index-not-found with a convention message when INDEX is 404', async () => {
    resolveDefaultBranch.mockResolvedValue({ ok: true, data: 'main' });
    fetchFile.mockResolvedValue({ ok: true, data: null });

    const result = await getIndex({ repo: 'owner/repo' }, null);

    expect(result.isError).toBe(true);
    const error = parseError(result);
    expect(error.code).toBe('index-not-found');
    expect(error.message.toLowerCase()).toContain('convention');
  });

  it('should surface a default-branch resolution error verbatim', async () => {
    resolveDefaultBranch.mockResolvedValue({ ok: false, error: { code: 'repo-not-found', message: 'nope' } });

    const result = await getIndex({ repo: 'owner/repo' }, null);

    expect(result.isError).toBe(true);
    expect(parseError(result).code).toBe('repo-not-found');
    expect(fetchFile).not.toHaveBeenCalled();
  });
});
