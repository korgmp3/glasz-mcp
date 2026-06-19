import { describe, it, expect } from 'vitest';
import { INSTRUCTIONS } from '../../src/instructions.js';

describe('INSTRUCTIONS', () => {
  it('should be a non-empty string', () => {
    expect(typeof INSTRUCTIONS).toBe('string');
    expect(INSTRUCTIONS.length).toBeGreaterThan(0);
  });

  it('should name all three trio files', () => {
    expect(INSTRUCTIONS).toContain('product.md');
    expect(INSTRUCTIONS).toContain('tech.md');
    expect(INSTRUCTIONS).toContain('test-plan.md');
  });

  it('should describe INDEX as a derived rollup', () => {
    expect(INSTRUCTIONS.toLowerCase()).toMatch(/derived.*rollup|rollup.*derived/);
  });

  it('should list the full story-status vocabulary', () => {
    for (const status of ['draft', 'in-progress', 'shipped', 'blocked', 'superseded', 'postponed']) {
      expect(INSTRUCTIONS).toContain(status);
    }
  });

  it('should list both independent status vocabularies (impl and test)', () => {
    expect(INSTRUCTIONS).toContain('TODO');
    expect(INSTRUCTIONS).toContain('IN-PROGRESS');
    expect(INSTRUCTIONS).toContain('DONE');
    expect(INSTRUCTIONS).toContain('COVERED');
    expect(INSTRUCTIONS).toContain('BLOCKED');
  });

  it('should state that implementation and test status are independent', () => {
    expect(INSTRUCTIONS.toUpperCase()).toContain('INDEPENDENT');
  });

  it('should include the AC ID join-scheme pattern', () => {
    expect(INSTRUCTIONS).toMatch(/[A-Z]+-S\d+-AC\d+/);
  });

  it('should mention GITHUB_REPO and the stateless-server contract', () => {
    expect(INSTRUCTIONS).toContain('GITHUB_REPO');
    expect(INSTRUCTIONS.toLowerCase()).toMatch(/stateless|no active-repo state|keeps no/);
  });

  it('should give entry-point guidance referencing both tools', () => {
    expect(INSTRUCTIONS).toContain('get_index');
    expect(INSTRUCTIONS).toContain('get_feature');
  });
});
