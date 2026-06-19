/**
 * get_feature tool handler (tech.md §3.2, §3.4) — MCP-BE-11.
 *
 * Fetches the trio (product.md, tech.md, test-plan.md) for one feature folder.
 * A missing file is reported as a missing marker rather than failing the call;
 * only when all three are missing does the call return feature-not-found.
 */

import { GitHubClient } from '../github.js';
import { err, okFeature, type ToolCallResult } from '../lib/result.js';
import { resolveRepo } from './resolve-repo.js';
import { TRIO_FILES, type FileBody, type MissingFile, type RepoRef } from '../types.js';

const SLUG_PATTERN = /^[A-Za-z0-9._-]+$/;

export const GET_FEATURE_DESCRIPTION =
  'Call this for any feature-specific question. Returns the trio of markdown ' +
  'files (product.md, tech.md, test-plan.md) for one feature folder under ' +
  'specs/features/<slug>/. Each file body is preceded by a "file: …, ref: …" ' +
  'header so you can cite the source. If any file is missing it is reported ' +
  'as missing rather than failing the whole call.';

export interface GetFeatureArgs {
  repo?: string;
  slug?: string;
}

export async function getFeature(args: GetFeatureArgs, token: string | null): Promise<ToolCallResult> {
  const slug = args.slug?.trim();
  if (!slug || !SLUG_PATTERN.test(slug)) {
    return err({
      code: 'github-error',
      message: `Invalid feature slug "${args.slug ?? ''}". Expected a folder name under specs/features/.`,
      hint: 'Slugs match ^[A-Za-z0-9._-]+$, e.g. "intake".',
    });
  }

  const resolved = resolveRepo(args.repo);
  if (!resolved.ok) {
    return err(resolved.error);
  }
  const repo = resolved.data as RepoRef;

  const client = new GitHubClient({ token });

  const branch = await client.resolveDefaultBranch(repo);
  if (!branch.ok) {
    return err(branch.error);
  }
  const ref = branch.data;

  const entries: Array<FileBody | MissingFile> = [];
  let foundAny = false;

  for (const trioFile of TRIO_FILES) {
    const filePath = `specs/features/${slug}/${trioFile}`;
    const result = await client.fetchFile(repo, filePath, ref);
    if (!result.ok) {
      // A non-404 GitHub error (e.g. 401, rate limit) aborts the whole call.
      return err(result.error);
    }
    if (result.data === null) {
      entries.push({ path: filePath, reason: 'not-found' });
    } else {
      foundAny = true;
      entries.push(result.data);
    }
  }

  if (!foundAny) {
    return err({
      code: 'feature-not-found',
      message: `No feature with slug ${slug} found in ${repo}. All three trio files returned 404.`,
      hint: 'Call get_index to discover valid slugs for this repo.',
    });
  }

  return okFeature(entries, repo, ref);
}
