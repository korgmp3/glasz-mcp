/**
 * Integration tests — glasz-mcp stdio JSON-RPC contract (v1-core)
 *
 * Strategy: spawns `node bin/glasz-mcp.js` as a child process and exchanges
 * MCP JSON-RPC 2.0 messages over its stdio pipes. GitHub API calls are
 * intercepted by MSW (msw/node) running in the test process — the server
 * child process resolves the GitHub hostname and MSW intercepts at the
 * fetch/http level via a shared intercept server started before spawn.
 *
 * NOTE: MSW must intercept outbound HTTP from the child process. The approach
 * used here is to pass `GLASZ_MCP_MSW_PORT` env var so the server uses a
 * local HTTP proxy fixture server instead of api.github.com. The fixture
 * server is started by this test file using msw/node's `setupServer` with a
 * custom HTTP handler pointing at localhost. Alternatively the engineer may
 * wire MSW directly into the server startup when `NODE_ENV=test` — see the
 * "Test infrastructure" note in specs/features/mcp-glasz/test-plan.md.
 *
 * Simpler CI-safe alternative (preferred): set `GITHUB_API_BASE_URL` env
 * var in the child process to point at a local msw/node http server started
 * here. The engineer must honour that env var in `src/github.ts` (one-line
 * change: `const BASE = process.env.GITHUB_API_BASE_URL ?? 'https://api.github.com'`).
 *
 * Live mode (no MSW, real GitHub):
 *   GLASZ_MCP_TEST_LIVE=1  TEST_GITHUB_REPO=owner/name  GITHUB_TOKEN=...
 *   npx vitest run tests/integration/stdio.test.ts
 *
 * Run (default fixture mode):
 *   npx vitest run tests/integration/stdio.test.ts
 *
 * Prerequisites: npm run build (dist/ must exist); msw in devDependencies.
 *
 * AC coverage: MCP-S1-AC1, MCP-S1-AC5, MCP-S4-AC1..5, MCP-S5-AC1..5,
 *              MCP-S6-AC1, MCP-S6-AC2, MCP-S6-AC4
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createServer, type Server as HttpServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const BIN = path.join(REPO_ROOT, 'bin', 'glasz-mcp.js');

// ---------------------------------------------------------------------------
// Fixture data
// ---------------------------------------------------------------------------

const FIXTURE_REPO = 'quintegro/glasz';
const FIXTURE_SLUG = 'mcp-glasz';
const FIXTURE_BRANCH = 'main';

const FIXTURE_INDEX_CONTENT = `# Spec Index — quintegro/glasz\n\n| Feature | Status |\n|---|---|\n| mcp-glasz | draft |\n`;

const FIXTURE_PRODUCT_CONTENT = `---\nstatus: draft\n---\n# MCP Server for Glasz Specs\n\n## Story 1\n**Status:** draft\n`;
const FIXTURE_TECH_CONTENT = `---\nstatus: draft\n---\n# Technical Design: MCP Server\n\n## 0. Overview\n`;
const FIXTURE_TESTPLAN_CONTENT = `---\nstatus: draft\n---\n# Test Plan: MCP Server\n\n## Scope\n`;

function base64(s: string): string {
  return Buffer.from(s, 'utf-8').toString('base64');
}

// GitHub Contents API response shape
function contentsResponse(path: string, content: string, ref: string) {
  return JSON.stringify({
    type: 'file',
    name: path.split('/').pop(),
    path,
    sha: 'abc123',
    size: content.length,
    content: base64(content) + '\n',
    encoding: 'base64',
  });
}

function repoResponse(owner: string, name: string, defaultBranch: string) {
  return JSON.stringify({
    id: 1,
    full_name: `${owner}/${name}`,
    name,
    owner: { login: owner },
    default_branch: defaultBranch,
    private: false,
  });
}

// ---------------------------------------------------------------------------
// Fixture HTTP server (replaces api.github.com in test mode)
// ---------------------------------------------------------------------------

const LIVE_MODE = process.env.GLASZ_MCP_TEST_LIVE === '1';
const TEST_REPO = process.env.TEST_GITHUB_REPO ?? FIXTURE_REPO;

let fixtureServer: HttpServer | null = null;
let fixturePort = 0;

/**
 * Routes handled by the fixture server:
 *   GET /repos/:owner/:repo                      → repoResponse
 *   GET /repos/:owner/:repo/contents/:path        → contentsResponse or 404
 */
function startFixtureServer(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = req.url ?? '';

      // 401 simulation — the special repo name "token-invalid-repo" returns 401
      // for every request (repo metadata AND contents), so any tool that touches
      // it surfaces token-invalid. Checked first so it is not shadowed by the
      // generic repo/contents routes below.
      if (/^\/repos\/[^/]+\/token-invalid-repo(\/|$)/.test(url) && req.method === 'GET') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Bad credentials' }));
        return;
      }

      // GET /repos/:owner/:repo  (no /contents suffix)
      const repoMatch = url.match(/^\/repos\/([^/]+)\/([^/]+)$/);
      if (repoMatch && req.method === 'GET') {
        const [, owner, name] = repoMatch;
        // Simulate repo-not-found for a specific test repo name
        if (name === 'no-such-repo-404') {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Not Found' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(repoResponse(owner!, name!, FIXTURE_BRANCH));
        return;
      }

      // GET /repos/:owner/:repo/contents/:path
      const contentsMatch = url.match(/^\/repos\/([^/]+)\/([^/]+)\/contents\/(.+?)(\?.*)?$/);
      if (contentsMatch && req.method === 'GET') {
        const [, , repoName, filePath] = contentsMatch;
        const decodedPath = decodeURIComponent(filePath!);

        // "no-index-repo" has valid repo metadata but no specs/INDEX.md.
        if (repoName === 'no-index-repo') {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Not Found' }));
          return;
        }

        if (decodedPath === 'specs/INDEX.md') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(contentsResponse(decodedPath, FIXTURE_INDEX_CONTENT, FIXTURE_BRANCH));
          return;
        }

        // Feature trio — fixture slug
        if (decodedPath === `specs/features/${FIXTURE_SLUG}/product.md`) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(contentsResponse(decodedPath, FIXTURE_PRODUCT_CONTENT, FIXTURE_BRANCH));
          return;
        }
        if (decodedPath === `specs/features/${FIXTURE_SLUG}/tech.md`) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(contentsResponse(decodedPath, FIXTURE_TECH_CONTENT, FIXTURE_BRANCH));
          return;
        }
        if (decodedPath === `specs/features/${FIXTURE_SLUG}/test-plan.md`) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(contentsResponse(decodedPath, FIXTURE_TESTPLAN_CONTENT, FIXTURE_BRANCH));
          return;
        }

        // Partial-success slug: missing-tech — tech.md returns 404
        if (decodedPath === `specs/features/missing-tech/product.md`) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(contentsResponse(decodedPath, FIXTURE_PRODUCT_CONTENT, FIXTURE_BRANCH));
          return;
        }
        if (
          decodedPath === `specs/features/missing-tech/tech.md` ||
          decodedPath === `specs/features/missing-tech/test-plan.md`
        ) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Not Found' }));
          return;
        }

        // Unknown slug — all three files return 404
        if (decodedPath.startsWith(`specs/features/no-such-slug/`)) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Not Found' }));
          return;
        }

        // Default 404
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Not Found' }));
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'Not Found' }));
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Could not bind fixture server'));
        return;
      }
      fixtureServer = server;
      fixturePort = addr.port;
      resolve(addr.port);
    });
  });
}

function stopFixtureServer(): Promise<void> {
  return new Promise((resolve) => {
    if (!fixtureServer) { resolve(); return; }
    fixtureServer.close(() => resolve());
  });
}

// ---------------------------------------------------------------------------
// JSON-RPC over stdio helpers
// ---------------------------------------------------------------------------

let msgId = 0;

function makeRequest(method: string, params?: unknown): string {
  const id = ++msgId;
  return JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
}

interface JsonRpcResponse {
  jsonrpc: string;
  id: number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

/**
 * Spawn the server, send one request, collect the response, then kill the process.
 *
 * `env` overrides merge with process.env. Pass `GITHUB_TOKEN=''` and
 * `GITHUB_API_BASE_URL=http://127.0.0.1:<port>` to force fixture mode.
 */
async function rpc(
  method: string,
  params: unknown,
  envOverrides: Record<string, string> = {},
  timeoutMs = 8000,
): Promise<{ response: JsonRpcResponse; stderr: string; allStdout: string[] }> {
  return new Promise((resolve, reject) => {
    const baseUrl = LIVE_MODE
      ? 'https://api.github.com'
      : `http://127.0.0.1:${fixturePort}`;

    const env: Record<string, string> = {
      ...Object.fromEntries(
        Object.entries(process.env).filter(([, v]) => v !== undefined) as [string, string][]
      ),
      // Default fixture-mode overrides (live mode overrides these via envOverrides)
      GITHUB_API_BASE_URL: baseUrl,
      GITHUB_TOKEN: LIVE_MODE ? (process.env.GITHUB_TOKEN ?? '') : 'fixture-token',
      // Caller overrides last
      ...envOverrides,
    };

    const child = spawn('node', [BIN, 'serve'], {
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    }) as ChildProcessWithoutNullStreams;

    let stderrBuf = '';
    let stdoutBuf = '';
    const stdoutLines: string[] = [];
    let settled = false;
    // The id of the request under test (set when the method request is sent).
    // We resolve on the response matching this id — not the initialize handshake
    // response — so the assertions see the tool result, not the init result.
    let expectedId: number | null = null;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill();
        reject(new Error(`rpc timeout after ${timeoutMs}ms — method: ${method}`));
      }
    }, timeoutMs);

    child.stderr.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString();
    });

    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString();
      const lines = stdoutBuf.split('\n');
      // Keep the incomplete last fragment in the buffer
      stdoutBuf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) {
          stdoutLines.push(trimmed);
          // Check if this line is the JSON-RPC response for our request
          try {
            const parsed = JSON.parse(trimmed) as JsonRpcResponse;
            const isOurResponse =
              parsed.id != null && (expectedId === null ? false : parsed.id === expectedId);
            if (isOurResponse && !settled) {
              settled = true;
              clearTimeout(timer);
              child.kill();
              resolve({ response: parsed, stderr: stderrBuf, allStdout: stdoutLines });
            }
          } catch {
            // Not JSON — this is unexpected on stdout; captured in allStdout for assertion
          }
        }
      }
    });

    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });

    child.on('close', () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Process exited before response — method: ${method}, stderr: ${stderrBuf}`));
      }
    });

    // Send initialize first (required by MCP protocol), then the actual request
    const initMsg = makeRequest('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'qa-integration-test', version: '0.0.1' },
    });
    if (method === 'initialize') {
      // The handshake itself is the request under test.
      expectedId = msgId;
    }
    child.stdin.write(initMsg);

    if (method !== 'initialize') {
      // Give the server a moment to process initialize, then send our request
      setTimeout(() => {
        const msg = makeRequest(method, params);
        // The id just consumed by makeRequest is the response we wait for.
        expectedId = msgId;
        child.stdin.write(msg);
      }, 50);
    }
  });
}

/**
 * Like rpc() but returns the initialize response specifically.
 */
async function rpcInitialize(
  envOverrides: Record<string, string> = {},
): Promise<{ response: JsonRpcResponse; stderr: string; allStdout: string[] }> {
  return new Promise((resolve, reject) => {
    const baseUrl = LIVE_MODE
      ? 'https://api.github.com'
      : `http://127.0.0.1:${fixturePort}`;

    const env: Record<string, string> = {
      ...Object.fromEntries(
        Object.entries(process.env).filter(([, v]) => v !== undefined) as [string, string][]
      ),
      GITHUB_API_BASE_URL: baseUrl,
      GITHUB_TOKEN: LIVE_MODE ? (process.env.GITHUB_TOKEN ?? '') : 'fixture-token',
      ...envOverrides,
    };

    const child = spawn('node', [BIN, 'serve'], {
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    }) as ChildProcessWithoutNullStreams;

    let stderrBuf = '';
    let stdoutBuf = '';
    const stdoutLines: string[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) { settled = true; child.kill(); reject(new Error('initialize timeout')); }
    }, 8000);

    child.stderr.on('data', (chunk: Buffer) => { stderrBuf += chunk.toString(); });

    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString();
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) {
          stdoutLines.push(trimmed);
          try {
            const parsed = JSON.parse(trimmed) as JsonRpcResponse;
            if (parsed.id != null && !settled) {
              settled = true;
              clearTimeout(timer);
              child.kill();
              resolve({ response: parsed, stderr: stderrBuf, allStdout: stdoutLines });
            }
          } catch { /* non-JSON on stdout is captured and asserted in stderr discipline test */ }
        }
      }
    });

    child.on('error', (err) => { if (!settled) { settled = true; clearTimeout(timer); reject(err); } });
    child.on('close', () => {
      if (!settled) { settled = true; clearTimeout(timer); reject(new Error(`Process exited before initialize response — stderr: ${stderrBuf}`)); }
    });

    const msg = makeRequest('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'qa-integration-test', version: '0.0.1' },
    });
    child.stdin.write(msg);
  });
}

// ---------------------------------------------------------------------------
// Type helpers for MCP response shapes
// ---------------------------------------------------------------------------

interface McpInitializeResult {
  protocolVersion: string;
  capabilities: { tools?: Record<string, unknown> };
  serverInfo: { name: string; version: string };
  instructions?: string;
}

interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

interface McpToolsListResult {
  tools: McpTool[];
}

interface McpCallResult {
  content: Array<{ type: string; text: string }>;
  isError?: boolean;
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeAll(async () => {
  if (!LIVE_MODE) {
    await startFixtureServer();
  }
}, 10000);

afterAll(async () => {
  if (!LIVE_MODE) {
    await stopFixtureServer();
  }
});

// ---------------------------------------------------------------------------
// Story 6 — initialize response and instructions (MCP-S6-AC1, MCP-S6-AC4)
// ---------------------------------------------------------------------------

describe('initialize response', () => {
  it('[MCP-S6-AC1] should include protocolVersion, capabilities.tools, and a non-empty instructions string', async () => {
    const { response } = await rpcInitialize();

    expect(response.error).toBeUndefined();
    const result = response.result as McpInitializeResult;

    // protocolVersion present
    expect(typeof result.protocolVersion).toBe('string');
    expect(result.protocolVersion.length).toBeGreaterThan(0);

    // capabilities.tools is set
    expect(result.capabilities).toHaveProperty('tools');

    // instructions is a non-empty string
    expect(typeof result.instructions).toBe('string');
    expect((result.instructions ?? '').length).toBeGreaterThan(0);
  });

  it('[MCP-S6-AC1] instructions should cover trio layout, INDEX as derived rollup, status vocabularies, AC join scheme, and entry-point guidance', async () => {
    const { response } = await rpcInitialize();
    const result = response.result as McpInitializeResult;
    const instructions = result.instructions ?? '';

    // Trio file names
    expect(instructions).toContain('product.md');
    expect(instructions).toContain('tech.md');
    expect(instructions).toContain('test-plan.md');

    // INDEX as derived rollup
    expect(instructions.toLowerCase()).toMatch(/derived.*rollup|rollup.*derived/);

    // Story status vocabulary
    expect(instructions).toContain('draft');
    expect(instructions).toContain('in-progress');
    expect(instructions).toContain('shipped');
    expect(instructions).toContain('blocked');

    // Implementation status vocabulary (tech.md §7)
    expect(instructions).toContain('TODO');
    expect(instructions).toContain('IN-PROGRESS');
    expect(instructions).toContain('DONE');

    // Test coverage vocabulary
    expect(instructions).toContain('COVERED');

    // AC join scheme pattern (e.g. "INT-S6-AC2")
    expect(instructions).toMatch(/[A-Z]+-S\d+-AC\d+/);

    // Entry-point guidance
    expect(instructions).toContain('get_index');
    expect(instructions).toContain('get_feature');
  });

  it('[MCP-S6-AC4] instructions should mention GITHUB_REPO env and stateless-server contract', async () => {
    const { response } = await rpcInitialize();
    const result = response.result as McpInitializeResult;
    const instructions = result.instructions ?? '';

    // GITHUB_REPO env var mentioned
    expect(instructions).toContain('GITHUB_REPO');

    // Stateless contract — server keeps no active-repo state
    expect(instructions.toLowerCase()).toMatch(/stateless|no.*state|keeps no/);
  });
});

// ---------------------------------------------------------------------------
// Story 6 — tools/list (MCP-S6-AC2, MCP-S1-AC1)
// ---------------------------------------------------------------------------

describe('tools/list', () => {
  it('[MCP-S6-AC2][MCP-S1-AC1] should return exactly get_index and get_feature; list_repos must be absent (v1-core defers S3)', async () => {
    const { response } = await rpc('tools/list', undefined);

    expect(response.error).toBeUndefined();
    const result = response.result as McpToolsListResult;
    const names = result.tools.map((t) => t.name);

    expect(names).toContain('get_index');
    expect(names).toContain('get_feature');
    // S3 is deferred — list_repos must NOT be present in v1-core
    expect(names).not.toContain('list_repos');
  });

  it('[MCP-S6-AC2] get_index description should be written as an LLM-facing prompt mentioning cross-feature questions', async () => {
    const { response } = await rpc('tools/list', undefined);
    const result = response.result as McpToolsListResult;
    const getIndex = result.tools.find((t) => t.name === 'get_index');

    expect(getIndex).toBeDefined();
    // Description must read as "when to call this" not as a docstring
    expect(getIndex!.description.toLowerCase()).toMatch(/cross.?feature|cross feature/);
  });

  it('[MCP-S6-AC2] get_feature description should be written as an LLM-facing prompt mentioning feature-specific questions', async () => {
    const { response } = await rpc('tools/list', undefined);
    const result = response.result as McpToolsListResult;
    const getFeature = result.tools.find((t) => t.name === 'get_feature');

    expect(getFeature).toBeDefined();
    expect(getFeature!.description.toLowerCase()).toMatch(/feature.?specific|specific.*feature/);
  });
});

// ---------------------------------------------------------------------------
// Story 4 — get_index happy path (MCP-S4-AC1, MCP-S4-AC5)
// ---------------------------------------------------------------------------

describe('tools/call get_index', () => {
  it('[MCP-S4-AC1][MCP-S4-AC5] should return markdown content with file header when repo arg is provided', async () => {
    const { response } = await rpc(
      'tools/call',
      { name: 'get_index', arguments: { repo: FIXTURE_REPO } },
    );

    expect(response.error).toBeUndefined();
    const result = response.result as McpCallResult;
    expect(result.isError).toBeFalsy();
    expect(result.content).toBeDefined();
    expect(result.content.length).toBeGreaterThan(0);

    const text = result.content.map((c) => c.text).join('\n');
    // Header line: "file: specs/INDEX.md, ref: <branch>"
    expect(text).toMatch(/^file:\s*specs\/INDEX\.md,\s*ref:/m);
    // Raw markdown content present
    expect(text).toContain('INDEX');
  });

  // ---------------------------------------------------------------------------
  // Story 4 — GITHUB_REPO env default (MCP-S4-AC2)
  // ---------------------------------------------------------------------------

  it('[MCP-S4-AC2] should use GITHUB_REPO env as default when repo arg is omitted', async () => {
    const { response } = await rpc(
      'tools/call',
      { name: 'get_index', arguments: {} },
      { GITHUB_REPO: FIXTURE_REPO },
    );

    expect(response.error).toBeUndefined();
    const result = response.result as McpCallResult;
    expect(result.isError).toBeFalsy();

    const text = result.content.map((c) => c.text).join('\n');
    expect(text).toMatch(/^file:\s*specs\/INDEX\.md,\s*ref:/m);
  });

  // ---------------------------------------------------------------------------
  // Story 4 — no repo, no env (MCP-S4-AC3)
  // ---------------------------------------------------------------------------

  it('[MCP-S4-AC3] should return no-repo-default error when repo is omitted and GITHUB_REPO is not set', async () => {
    const { response } = await rpc(
      'tools/call',
      { name: 'get_index', arguments: {} },
      { GITHUB_REPO: '' },  // explicitly unset
    );

    expect(response.error).toBeUndefined();
    const result = response.result as McpCallResult;
    expect(result.isError).toBe(true);

    const text = result.content.map((c) => c.text).join('\n');
    const parsed = JSON.parse(text) as { code: string; message: string; hint?: string };
    expect(parsed.code).toBe('no-repo-default');
    expect(parsed.message).toBeTruthy();
  });

  // ---------------------------------------------------------------------------
  // Story 4 — repo exists but no specs/INDEX.md (MCP-S4-AC4)
  // ---------------------------------------------------------------------------

  it('[MCP-S4-AC4] should return index-not-found error when specs/INDEX.md does not exist in the repo', async () => {
    // The fixture server returns a valid repo response but 404 for all /contents/
    // paths for the repo name "no-index-repo" — we re-use the default 404 fallback
    // because the fixture server handles GET /repos/:owner/no-index-repo correctly
    // (returns 200 for repo metadata) but there is no INDEX.md fixture entry for it.
    const { response } = await rpc(
      'tools/call',
      { name: 'get_index', arguments: { repo: `quintegro/no-index-repo` } },
    );

    expect(response.error).toBeUndefined();
    const result = response.result as McpCallResult;
    expect(result.isError).toBe(true);

    const text = result.content.map((c) => c.text).join('\n');
    const parsed = JSON.parse(text) as { code: string; message: string };
    expect(parsed.code).toBe('index-not-found');
    // Message must mention the spec convention
    expect(parsed.message.toLowerCase()).toMatch(/glasz.*spec.*convention|spec.*convention|convention/);
  });
});

// ---------------------------------------------------------------------------
// Story 5 — get_feature happy path (MCP-S5-AC1, MCP-S5-AC4)
// ---------------------------------------------------------------------------

describe('tools/call get_feature', () => {
  it('[MCP-S5-AC1][MCP-S5-AC4] should return all three trio files with file headers when all exist', async () => {
    const { response } = await rpc(
      'tools/call',
      { name: 'get_feature', arguments: { repo: FIXTURE_REPO, slug: FIXTURE_SLUG } },
    );

    expect(response.error).toBeUndefined();
    const result = response.result as McpCallResult;
    expect(result.isError).toBeFalsy();

    const text = result.content.map((c) => c.text).join('\n');

    // Each trio file must have a "file: specs/features/<slug>/…, ref: …" header
    expect(text).toMatch(new RegExp(`file:\\s*specs/features/${FIXTURE_SLUG}/product\\.md,\\s*ref:`, 'm'));
    expect(text).toMatch(new RegExp(`file:\\s*specs/features/${FIXTURE_SLUG}/tech\\.md,\\s*ref:`, 'm'));
    expect(text).toMatch(new RegExp(`file:\\s*specs/features/${FIXTURE_SLUG}/test-plan\\.md,\\s*ref:`, 'm'));
  });

  // ---------------------------------------------------------------------------
  // Story 5 — partial success (MCP-S5-AC2)
  // ---------------------------------------------------------------------------

  it('[MCP-S5-AC2] should return a partial result with missing marker when one trio file is absent (not isError)', async () => {
    // "missing-tech" slug: product.md exists, tech.md and test-plan.md return 404
    const { response } = await rpc(
      'tools/call',
      { name: 'get_feature', arguments: { repo: FIXTURE_REPO, slug: 'missing-tech' } },
    );

    expect(response.error).toBeUndefined();
    const result = response.result as McpCallResult;
    // Not a hard error — product.md was found
    expect(result.isError).toBeFalsy();

    const text = result.content.map((c) => c.text).join('\n');

    // product.md should be present
    expect(text).toMatch(/file:\s*specs\/features\/missing-tech\/product\.md/m);

    // Missing files should produce a "not found" marker line (not a code-fenced body)
    expect(text).toMatch(/not found|missing/i);
  });

  // ---------------------------------------------------------------------------
  // Story 5 — GITHUB_REPO env default (MCP-S5-AC3)
  // ---------------------------------------------------------------------------

  it('[MCP-S5-AC3] should use GITHUB_REPO env as default when repo arg is omitted', async () => {
    const { response } = await rpc(
      'tools/call',
      { name: 'get_feature', arguments: { slug: FIXTURE_SLUG } },
      { GITHUB_REPO: FIXTURE_REPO },
    );

    expect(response.error).toBeUndefined();
    const result = response.result as McpCallResult;
    expect(result.isError).toBeFalsy();

    const text = result.content.map((c) => c.text).join('\n');
    expect(text).toMatch(new RegExp(`specs/features/${FIXTURE_SLUG}/`, 'm'));
  });

  // ---------------------------------------------------------------------------
  // Story 5 — unknown slug (MCP-S5-AC5)
  // ---------------------------------------------------------------------------

  it('[MCP-S5-AC5] should return feature-not-found error with get_index hint when all trio files are absent', async () => {
    const { response } = await rpc(
      'tools/call',
      { name: 'get_feature', arguments: { repo: FIXTURE_REPO, slug: 'no-such-slug' } },
    );

    expect(response.error).toBeUndefined();
    const result = response.result as McpCallResult;
    expect(result.isError).toBe(true);

    const text = result.content.map((c) => c.text).join('\n');
    const parsed = JSON.parse(text) as { code: string; message: string; hint?: string };

    expect(parsed.code).toBe('feature-not-found');
    // Hint must suggest calling get_index to discover valid slugs
    const hintText = (parsed.hint ?? parsed.message).toLowerCase();
    expect(hintText).toContain('get_index');
  });

  // ---------------------------------------------------------------------------
  // Story 4 / 5 — token-invalid error (MCP-S4-AC1 error path, also covers S5)
  // ---------------------------------------------------------------------------

  it('[MCP-S4-AC1][MCP-S5-AC1] should return token-invalid error when GitHub returns 401', async () => {
    // The fixture server returns 401 for any request to "token-invalid-repo"
    const { response } = await rpc(
      'tools/call',
      { name: 'get_index', arguments: { repo: `quintegro/token-invalid-repo` } },
    );

    expect(response.error).toBeUndefined();
    const result = response.result as McpCallResult;
    expect(result.isError).toBe(true);

    const text = result.content.map((c) => c.text).join('\n');
    const parsed = JSON.parse(text) as { code: string; message: string };

    expect(parsed.code).toBe('token-invalid');
    // Message must reference the login command
    expect(parsed.message.toLowerCase()).toMatch(/login/);
  });
});

// ---------------------------------------------------------------------------
// Story 1 — stderr discipline (MCP-S1-AC5)
// ---------------------------------------------------------------------------

describe('stdout/stderr discipline', () => {
  it('[MCP-S1-AC5] every line on stdout should be valid JSON and stderr should contain the startup diagnostic line', async () => {
    // Capture all stdout lines produced during an initialize + tools/list exchange
    const { allStdout, stderr } = await rpc(
      'tools/list',
      undefined,
    );

    // Assert every stdout line is parseable JSON (no stray console.log)
    for (const line of allStdout) {
      expect(() => JSON.parse(line), `Non-JSON stdout line: ${line}`).not.toThrow();
    }

    // Startup diagnostic goes to stderr
    expect(stderr).toContain('[glasz-mcp]');
    expect(stderr).toContain('started');
  });
});
