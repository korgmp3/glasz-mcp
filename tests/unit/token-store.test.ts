import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFile, stat } from 'node:fs/promises';
import { readToken } from '../../src/auth/token-store.js';

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(),
  stat: vi.fn(),
}));

const mockReadFile = vi.mocked(readFile);
const mockStat = vi.mocked(stat);

const validToken = JSON.stringify({
  access_token: 'ghp_fromfile',
  token_type: 'bearer',
  scope: 'repo',
  login: 'octocat',
  created_at: '2026-06-19T00:00:00Z',
});

describe('readToken', () => {
  const originalEnv = process.env.GITHUB_TOKEN;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.GITHUB_TOKEN;
    // Default: a private (0600) file.
    mockStat.mockResolvedValue({ mode: 0o100600 } as unknown as Awaited<ReturnType<typeof stat>>);
  });

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = originalEnv;
  });

  it('should prefer the GITHUB_TOKEN env var over the file', async () => {
    process.env.GITHUB_TOKEN = 'ghp_fromenv';

    const result = await readToken();

    expect(result).toEqual({ token: 'ghp_fromenv', source: 'env' });
    expect(mockReadFile).not.toHaveBeenCalled();
  });

  it('should return the file token when the env var is absent and the file is valid', async () => {
    mockReadFile.mockResolvedValue(validToken);

    const result = await readToken();

    expect(result).toEqual({ token: 'ghp_fromfile', source: 'file' });
  });

  it('should return none when the file is absent (ENOENT)', async () => {
    const enoent = Object.assign(new Error('no file'), { code: 'ENOENT' });
    mockReadFile.mockRejectedValue(enoent);

    const result = await readToken();

    expect(result).toEqual({ token: null, source: 'none' });
  });

  it('should return none and log when the file is malformed JSON', async () => {
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    mockReadFile.mockResolvedValue('{ not json');

    const result = await readToken();

    expect(result).toEqual({ token: null, source: 'none' });
    expect(stderr).toHaveBeenCalled();
    stderr.mockRestore();
  });

  it('should return none when the file has no access_token field', async () => {
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    mockReadFile.mockResolvedValue(JSON.stringify({ token_type: 'bearer' }));

    const result = await readToken();

    expect(result.token).toBeNull();
    expect(result.source).toBe('none');
    stderr.mockRestore();
  });

  it('should emit a stderr warning when the file is group/other-readable', async () => {
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    mockReadFile.mockResolvedValue(validToken);
    mockStat.mockResolvedValue({ mode: 0o100644 } as unknown as Awaited<ReturnType<typeof stat>>);

    const result = await readToken();

    expect(result.source).toBe('file');
    const warned = stderr.mock.calls.some((call) => String(call[0]).includes('0600'));
    expect(warned).toBe(true);
    stderr.mockRestore();
  });
});
