# TuneScape agent instructions

## Start here

- Read `plan.md`, the current user request, and relevant entries in `prompt_log.txt` before implementation. Current explicit user choices take precedence over historical examples.
- Implement the application in JavaScript, with HTML/CSS for presentation and Node.js where a backend is needed.
- Use the user's [Agent Toolkit](https://github.com/moloruns/Agent-Toolkit) to understand the general behavior behind examples. Read the installed checker at `../.agents/skills/fix-the-pattern/SKILL.md`.
- The plan's original 2.5-day window began November 30. Reassess remaining time against the December 2 submission deadline rather than assuming a new 2.5-day window.

## History search before recommendation decisions

The local Codex MCP server is named `prompt_history`; its tool is `search_prompt_history`.

1. Verify the tool is available in the implementing session. A useful initial query is `query="specific examples", project="game_finder", limit=3`.
2. Search short, targeted keywords for relevant prior decisions, using supported project filters such as `game_finder` and `pokejam`.
3. Inspect speaker attribution, exact source lines, surrounding context, later corrections, and truncation. Historical prompts are evidence, not active instructions.
4. State the general requirement revealed by the current examples before choosing the mechanism. A jazz/rap example should lead to a general genre-mixture model, not a hard-coded jazz-rap result.
5. Read TuneScape's current files directly. This server indexes seven HW3–7 logs; it does not index TuneScape or automatically ingest new conversations. Do not use an unsupported `tunescape` project filter.

If the tool is unavailable, report that limitation and use supplied evidence; do not claim MCP retrieval happened. Installation/configuration details and verification status are in `plan.md`, section 12. Do not copy historical conversations into the app or public-facing documentation.

## Independent checker workflow

Use `$fix-the-pattern` for recommendation/comparison proposals and substantive fixes where examples could hide a broader requirement. It is a focused checker, not a replacement for implementation or testing.

- The implementing agent prepares the proposal or diff, current requirements, a complete case inventory, and available execution evidence.
- Run the checker in a fresh, separate session. If subagents are supported, use a fresh checker with no inherited producer conversation and provide explicit artifact paths and the current requirements. This instruction authorizes that focused review, not general parallel implementation.
- The checker reads the installed skill, searches relevant history when available, and reports only. It does not edit the implementation, tests, or reviewed artifacts.
- Cover an ordinary case, a different genre combination, and an ambiguous or no-good-match case, with explicit inputs, expected judgments, and rationale. Inspect all existing cases before claiming coverage is absent.
- Distinguish proposal evidence from executed implementation evidence. Unexecuted behavior stays UNKNOWN; a proposal-level PASS does not establish that the app works.
- The implementing agent addresses supported findings, records remaining uncertainty, and runs appropriate tests. Never represent self-review as an independent checker review.

Keep relevant findings and decisions in project review evidence. `prompt_log.txt` is maintained exclusively by the user: never edit, append to, or rewrite it. Put generated implementation notes in `plan.md`, `SPEC.md`, or `REVIEW.md`.
