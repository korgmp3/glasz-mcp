/**
 * Token store — read path (tech.md §5).
 *
 * Reads the stored OAuth token at server startup. The write path (device-flow
 * OAuth, S2) is deferred to v1.x and lives in `src/cli/login.ts` (stubbed).
 *
 * Priority: GITHUB_TOKEN env var > ~/.glasz-mcp/auth.json > unauthenticated.
 *
 * Never throws — errors (unreadable file, malformed JSON) are treated as
 * 'none' and logged to stderr.
 */

import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import type { TokenFile } from '../types.js';

export interface ReadTokenResult {
  token: string | null; // null = no token, proceed unauthenticated
  source: 'file' | 'env' | 'none';
}

export function authFilePath(): string {
  return path.join(homedir(), '.glasz-mcp', 'auth.json');
}

export async function readToken(): Promise<ReadTokenResult> {
  // 1. GITHUB_TOKEN env override — used for CI/testing; not advertised to users.
  const envToken = process.env.GITHUB_TOKEN;
  if (envToken && envToken.trim() !== '') {
    return { token: envToken, source: 'env' };
  }

  // 2. ~/.glasz-mcp/auth.json
  const filePath = authFilePath();

  let raw: string;
  try {
    raw = await readFile(filePath, 'utf-8');
  } catch (error) {
    // Absent or unreadable → unauthenticated. Distinguish ENOENT (silent) from
    // other read errors (logged) per §5.1.
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`[glasz-mcp] could not read ${filePath}: ${message}\n`);
    }
    return { token: null, source: 'none' };
  }

  // Mode-0600 warning: emit to stderr if group/other bits are set.
  try {
    const fileStat = await stat(filePath);
    if ((fileStat.mode & 0o177) !== 0) {
      process.stderr.write(
        `[glasz-mcp] warning: ${filePath} is group/other-readable; expected mode 0600\n`,
      );
    }
  } catch {
    // stat failure is non-fatal — the read already succeeded.
  }

  // 3. Parse as TokenFile.
  let parsed: TokenFile;
  try {
    parsed = JSON.parse(raw) as TokenFile;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`[glasz-mcp] could not parse ${filePath}: ${message}\n`);
    return { token: null, source: 'none' };
  }

  if (!parsed || typeof parsed.access_token !== 'string' || parsed.access_token.trim() === '') {
    process.stderr.write(`[glasz-mcp] ${filePath} has no access_token field\n`);
    return { token: null, source: 'none' };
  }

  return { token: parsed.access_token, source: 'file' };
}
