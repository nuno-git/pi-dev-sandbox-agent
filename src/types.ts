/**
 * Core types for the multi-agent TDD system.
 */

// ── Task Input ──────────────────────────────────────────────

/** A task specification that the system will build. */
export interface TaskSpec {
  description: string;
  language: string;
  targetDir?: string;
  contextFiles?: string[];
  skills?: string[];
  pushOnComplete?: boolean;
  branch?: string;
  testCommand?: string;
  buildCommand?: string;
}

// ── Build Plan (output of the planner agent) ────────────────

/** A single unit of work in the build plan. */
export interface BuildStep {
  id: string;
  description: string;
  /** Step IDs that must complete before this one starts */
  dependsOn: string[];
  /** Files this step will create or modify */
  files: string[];
  /** The prompt to send to the builder agent */
  prompt: string;
}

/** The full build plan with execution order. */
export interface BuildPlan {
  /** Steps grouped into waves — each wave runs in parallel, waves run sequentially */
  waves: BuildStep[][];
  /** Summary of the overall approach */
  summary: string;
}

// ── Goal Analysis (output of the analyst agent) ─────────────

export interface GoalAnalysis {
  /** Restated, precise goal */
  goal: string;
  /** Acceptance criteria */
  criteria: string[];
  /** Test cases to write (before implementation) */
  tests: TestCase[];
  /** Key architectural decisions */
  architecture: string[];
  /** What test framework/runner to use */
  testFramework: string;
  /** How to verify success */
  verifyCommand: string;
}

export interface TestCase {
  name: string;
  description: string;
  /** The file this test belongs in */
  file: string;
  /** Whether this is unit, integration, or e2e */
  type: "unit" | "integration" | "e2e";
}

// ── Execution Results ───────────────────────────────────────

export interface StepResult {
  stepId: string;
  success: boolean;
  output: string;
  filesChanged: string[];
  error?: string;
}

// ── Verification (output of the verifier agent) ─────────────

export interface VerificationResult {
  testsPassed: boolean;
  buildPassed: boolean;
  /** Issues the verifier could NOT fix itself */
  remainingIssues: VerificationIssue[];
  /** Issues the verifier DID fix */
  fixes: string[];
}

export interface VerificationIssue {
  /** What's wrong */
  description: string;
  /** Which files are involved */
  files: string[];
  /** Error output / stack trace */
  errorOutput: string;
  /** The verifier's best guess at root cause */
  rootCause: string;
  /** Suggested fix approach for the planner */
  suggestedFix: string;
}

// ── Run Result ──────────────────────────────────────────────

export interface RunResult {
  success: boolean;
  branch: string;
  commits: string[];
  testsPassed: boolean;
  buildPassed: boolean;
  summary: string;
  errors: string[];
  plan?: BuildPlan;
  goalAnalysis?: GoalAnalysis;
  stepResults: StepResult[];
  /** How many plan→execute→verify iterations ran */
  iterations: number;
}

// ── Agent Config ────────────────────────────────────────────

export interface AgentConfig {
  workDir: string;
  /** Directory containing .pi/agents/ definitions (default: dirname of CLI script) */
  projectRoot?: string;
  /** Default model (e.g. "glm-coding/glm-4.5-air" or "claude-sonnet-4-5") */
  model?: string;
  thinkingLevel?: "off" | "minimal" | "low" | "medium" | "high";
  /** Anthropic API key */
  apiKey?: string;
  /** GLM Coding API key */
  glmApiKey?: string;
  skillPaths?: string[];
  maxTurnsPerAgent?: number;
  /** Max plan→execute→verify loop iterations (default: 3) */
  maxIterations?: number;
}
