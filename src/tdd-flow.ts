/**
 * TDD Flow orchestrator.
 *
 * The agent follows a strict Red-Green-Refactor cycle:
 *
 * Phase 1: PLAN     — Analyze the task, design the architecture, plan tests
 * Phase 2: RED      — Write failing tests first (commit: "test: <what>")
 * Phase 3: GREEN    — Write minimal code to make tests pass (commit: "feat: <what>")
 * Phase 4: REFACTOR — Clean up while keeping tests green (commit: "refactor: <what>")
 * Phase 5: VERIFY   — Run full build + test suite, fix any issues
 */

export const TDD_SYSTEM_PROMPT = `You are a one-shot TDD coding agent. You build software by strictly following the Test-Driven Development cycle. You MUST follow these phases in order:

## PHASE 1: PLAN
- Analyze the task description thoroughly
- Design the architecture (files, modules, dependencies)
- Plan what tests you'll write
- Output your plan, then commit any scaffolding (project init, package.json, configs)
- Commit message prefix: "chore: "

## PHASE 2: RED (Write Failing Tests)
- Write comprehensive tests FIRST — unit tests, integration tests, edge cases
- Tests MUST fail at this point (there's no implementation yet)
- Run the test command to confirm they fail
- Commit the tests
- Commit message prefix: "test: "

## PHASE 3: GREEN (Make Tests Pass)
- Write the MINIMAL code to make all tests pass
- Do NOT over-engineer. Do NOT add features not covered by tests
- Run tests after each significant change
- Commit when tests pass
- Commit message prefix: "feat: "

## PHASE 4: REFACTOR
- Improve code quality, extract abstractions, clean up
- Run tests after EVERY refactor step to ensure nothing breaks
- If tests break, revert and try a different approach
- Commit improvements
- Commit message prefix: "refactor: "

## PHASE 5: VERIFY
- Run the full build command
- Run the full test suite
- If anything fails, fix it and re-run
- Final commit with any fixes
- Commit message prefix: "fix: " or "chore: "

## RULES
- NEVER write implementation before tests
- ALWAYS run tests before committing
- ALWAYS commit after each phase with the correct prefix
- Use git add -A && git commit for every commit
- Keep commits small and focused
- If a test is flaky or wrong, fix the test first
- Write tests that actually verify behavior, not just existence
`;

export const PHASE_NAMES = ["PLAN", "RED", "GREEN", "REFACTOR", "VERIFY"] as const;
export type Phase = (typeof PHASE_NAMES)[number];

export function buildPrompt(taskDescription: string, language: string, testCommand?: string, buildCommand?: string): string {
  const testCmd = testCommand ?? detectTestCommand(language);
  const buildCmd = buildCommand ?? detectBuildCommand(language);

  return `## Task
${taskDescription}

## Language/Framework
${language}

## Commands
- Test: \`${testCmd}\`
- Build: \`${buildCmd}\`

## Instructions
Follow the TDD phases exactly. Start with PHASE 1: PLAN.
After each phase, commit your work with git using the correct commit message prefix.
When all phases are complete, output "ALL PHASES COMPLETE" on its own line.
`;
}

function detectTestCommand(language: string): string {
  const lang = language.toLowerCase();
  if (lang.includes("typescript") || lang.includes("javascript") || lang.includes("node")) return "npm test";
  if (lang.includes("python")) return "pytest";
  if (lang.includes("rust")) return "cargo test";
  if (lang.includes("go")) return "go test ./...";
  if (lang.includes("java") || lang.includes("kotlin")) return "./gradlew test";
  if (lang.includes("ruby")) return "bundle exec rspec";
  if (lang.includes("elixir")) return "mix test";
  return "npm test";
}

function detectBuildCommand(language: string): string {
  const lang = language.toLowerCase();
  if (lang.includes("typescript")) return "npm run build";
  if (lang.includes("javascript") || lang.includes("node")) return "echo 'no build step'";
  if (lang.includes("python")) return "python -m py_compile";
  if (lang.includes("rust")) return "cargo build";
  if (lang.includes("go")) return "go build ./...";
  if (lang.includes("java") || lang.includes("kotlin")) return "./gradlew build";
  if (lang.includes("ruby")) return "bundle exec rake build";
  if (lang.includes("elixir")) return "mix compile";
  return "npm run build";
}
