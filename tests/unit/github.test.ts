import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the Octokit class so no real HTTP is performed. Each test sets the
// behaviour of repos.get / repos.getContent before instantiating the client.
const reposGet = vi.fn();
const reposGetContent = vi.fn();

vi.mock('@octokit/rest', () => ({
  Octokit: vi.fn().mockImplementation(() => ({
    repos: { get: reposGet, getContent: reposGetContent },
  })),
}));

import { GitHubClient, mapGitHubError, splitRepo } from '../../src/github.js';
import type { RepoRef } from '../../src/types.js';

const REPO: RepoRef = 'owner/repo';

function httpError(status: number, extra: Record<string, unknown> = {}): Error & { status: number } {
  return Object.assign(new Error(`HTTP ${status}`), { status, ...extra });
}

describe('splitRepo', () => {
  it('should split owner/name on the first slash', () => {
    expect(splitRepo('quintegro/glasz')).toEqual({ owner: 'quintegro', name: 'glasz' });
  });
});

describe('GitHubClient.resolveDefaultBranch', () => {
  beforeEach(() => vi.clearAllMocks());

  it('should return the default branch on 200', async () => {
    reposGet.mockResolvedValue({ data: { default_branch: 'main' } });
    const client = new GitHubClient({ token: 'x' });

    const result = await client.resolveDefaultBranch(REPO);

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toBe('main');
  });

  it('should map a 404 to repo-not-found', async () => {
    reposGet.mockRejectedValue(httpError(404));
    const client = new GitHubClient({ token: 'x' });

    const result = await client.resolveDefaultBranch(REPO);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('repo-not-found');
  });
});

describe('GitHubClient.fetchFile', () => {
  beforeEach(() => vi.clearAllMocks());

  it('should base64-decode the Contents API response on 200', async () => {
    const content = '# hello\n';
    reposGetContent.mockResolvedValue({
      data: { type: 'file', content: Buffer.from(content, 'utf-8').toString('base64'), encoding: 'base64' },
    });
    const client = new GitHubClient({ token: 'x' });

    const result = await client.fetchFile(REPO, 'specs/INDEX.md', 'main');

    expect(result.ok).toBe(true);
    if (result.ok && result.data) {
      expect(result.data.content).toBe(content);
      expect(result.data.path).toBe('specs/INDEX.md');
      expect(result.data.ref).toBe('main');
    }
  });

  it('should return data:null on a 404 (caller decides if fatal)', async () => {
    reposGetContent.mockRejectedValue(httpError(404));
    const client = new GitHubClient({ token: 'x' });

    const result = await client.fetchFile(REPO, 'specs/INDEX.md', 'main');

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toBeNull();
  });

  it('should return data:null when the entry is a directory, not a file', async () => {
    reposGetContent.mockResolvedValue({ data: [{ type: 'dir' }] });
    const client = new GitHubClient({ token: 'x' });

    const result = await client.fetchFile(REPO, 'specs', 'main');

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toBeNull();
  });

  it('should surface a 401 as token-invalid', async () => {
    reposGetContent.mockRejectedValue(httpError(401));
    const client = new GitHubClient({ token: 'x' });

    const result = await client.fetchFile(REPO, 'specs/INDEX.md', 'main');

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('token-invalid');
  });
});

describe('mapGitHubError', () => {
  it('should map 401 to token-invalid with a login hint', () => {
    const error = mapGitHubError(httpError(401), { repo: REPO });
    expect(error.code).toBe('token-invalid');
    expect(error.message.toLowerCase()).toContain('login');
  });

  it('should map 404 to repo-not-found', () => {
    expect(mapGitHubError(httpError(404), { repo: REPO }).code).toBe('repo-not-found');
  });

  it('should map 403 with x-ratelimit-remaining 0 to rate-limited', () => {
    const error = mapGitHubError(
      httpError(403, { response: { headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1718784000' } } }),
      { repo: REPO },
    );
    expect(error.code).toBe('rate-limited');
    expect(error.message).toContain('Resets at');
  });

  it('should map a plain 403 (not rate-limited) to github-error', () => {
    const error = mapGitHubError(httpError(403), { repo: REPO });
    expect(error.code).toBe('github-error');
  });

  it('should map 422 to sso-required naming the org', () => {
    const error = mapGitHubError(httpError(422), { repo: REPO });
    expect(error.code).toBe('sso-required');
    expect(error.message).toContain('owner');
  });

  it('should map any other status to github-error', () => {
    expect(mapGitHubError(httpError(500), { repo: REPO }).code).toBe('github-error');
  });
});
