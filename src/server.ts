/**
 * MCP server setup (tech.md §3, §6.4) — MCP-BE-9.
 *
 * Builds the McpServer with the tools capability + instructions, registers the
 * v1-core tool catalog (get_index + get_feature only — list_repos is deferred),
 * wires the StdioServerTransport, and writes the startup diagnostic to stderr.
 *
 * The StdioServerTransport is the single transport-swap point for the v2 HTTP
 * deployment (tech.md §10). Nothing else in this file is transport-aware.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { readToken } from './auth/token-store.js';
import { INSTRUCTIONS } from './instructions.js';
import { GET_INDEX_DESCRIPTION, getIndex } from './tools/get-index.js';
import { GET_FEATURE_DESCRIPTION, getFeature } from './tools/get-feature.js';

const REPO_PATTERN = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const SLUG_PATTERN = /^[A-Za-z0-9._-]+$/;

async function readVersion(): Promise<string> {
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const pkgPath = path.resolve(here, '..', 'package.json');
    const raw = await readFile(pkgPath, 'utf-8');
    const pkg = JSON.parse(raw) as { version?: string };
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export async function buildServer(token: string | null): Promise<McpServer> {
  const version = await readVersion();

  const server = new McpServer(
    { name: 'glasz-mcp', version },
    {
      capabilities: { tools: {} },
      instructions: INSTRUCTIONS,
    },
  );

  server.registerTool(
    'get_index',
    {
      description: GET_INDEX_DESCRIPTION,
      inputSchema: {
        repo: z
          .string()
          .regex(REPO_PATTERN)
          .optional()
          .describe(
            'GitHub repository in "owner/name" form. Optional if the MCP client config sets GITHUB_REPO; required otherwise.',
          ),
      },
    },
    async (args) => getIndex({ repo: args.repo }, token),
  );

  server.registerTool(
    'get_feature',
    {
      description: GET_FEATURE_DESCRIPTION,
      inputSchema: {
        repo: z
          .string()
          .regex(REPO_PATTERN)
          .optional()
          .describe('Optional if GITHUB_REPO is set; required otherwise.'),
        slug: z
          .string()
          .regex(SLUG_PATTERN)
          .describe('Feature folder name under specs/features/, e.g. "intake".'),
      },
    },
    async (args) => getFeature({ repo: args.repo, slug: args.slug }, token),
  );

  return server;
}

export async function serve(): Promise<void> {
  const { token, source } = await readToken();

  const githubRepo = process.env.GITHUB_REPO?.trim();
  process.stderr.write(
    `[glasz-mcp] started — token: ${token ? `present (${source})` : 'absent'}, ` +
      `GITHUB_REPO: ${githubRepo ? githubRepo : '(not set)'}\n`,
  );
  if (!token) {
    process.stderr.write(
      '[glasz-mcp] no token — unauthenticated (60 req/h, public repos only). ' +
        'Set GITHUB_TOKEN for private repos and a 5,000 req/h limit.\n',
    );
  }

  const server = await buildServer(token);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
