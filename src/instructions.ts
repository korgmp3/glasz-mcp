/**
 * Server `instructions` block (tech.md §3.1) — the schema legend the LLM reads
 * at session start. Single source of truth so it is easy to edit and unit-test.
 */

export const INSTRUCTIONS = `
You are connected to glasz-mcp, a read-only MCP server that fetches spec files
from glasz-style repositories on GitHub.

Spec layout (the "trio"):
  - Every feature lives in specs/features/<slug>/ and consists of three files:
    - product.md     - user stories, acceptance criteria, problem statement
    - tech.md        - architecture, data model, task table (section 7)
    - test-plan.md   - AC coverage matrix and test cases
  - specs/INDEX.md is a DERIVED rollup of feature-status, AC implementation,
    and AC test coverage across all features. It is regenerated from the trio
    by a script and is never authoritative on its own. When a fact disagrees
    between INDEX and the trio, the trio wins.

Status vocabularies (do not conflate):
  - Story status (product.md):    draft | in-progress | shipped | blocked |
                                  superseded | postponed
  - Implementation status         (tech.md section 7 task table, column
                                  "Status"):  TODO | IN-PROGRESS | DONE
  - Test coverage status          (test-plan.md AC matrix):  COVERED | TODO |
                                  BLOCKED | INTENTIONALLY_NOT_COVERED
  Implementation status and test status are INDEPENDENT signals. A story can
  be IN-PROGRESS implementation-wise while every AC is still TODO on test
  coverage, and vice versa. Never collapse them.

AC join scheme:
  - AC identifiers have the shape <EPIC>-S<N>-AC<M> (e.g. INT-S6-AC2).
  - The same AC ID appears in all three trio files. Use it to join facts
    across product (definition), tech (task delivery), and test-plan (coverage).

Entry points (when to call which tool):
  - For cross-feature questions ("what is blocked across the project?",
    "what shipped this quarter?") call get_index first.
  - For feature-specific questions ("tell me about INT-S6", "what is the test
    status of intake?") call get_feature with the slug.
  - If you do not know which repository the user means, ask the user for an
    "owner/name" repository, or rely on the GITHUB_REPO default.

Stateless server contract:
  - This server keeps NO active-repo state across calls. Every tool that
    operates on a repository takes a 'repo' argument shaped "owner/name".
  - If the user named a repo earlier in the conversation, keep using it in
    subsequent tool calls — track it in your own context.
  - An optional GITHUB_REPO environment variable in the client config supplies
    a default repo for single-project users. If GITHUB_REPO is set and 'repo'
    is omitted, the env value is used.

Authentication:
  - Public repositories are readable without a token. For private repositories,
    set a GITHUB_TOKEN in the MCP client config.
  - If any tool returns a 'no-token' or 'token-invalid' error, instruct the
    user to provide a valid GitHub token (a future release adds OAuth login).
`.trim();
