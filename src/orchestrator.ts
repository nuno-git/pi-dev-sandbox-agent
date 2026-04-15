/**
 * Orchestrator — the "router agent" that coordinates the full TDD flow.
 *
 * Flow:
 *   1. ANALYZE   →  analyst agent produces GoalAnalysis (runs once)
 *   2. PLAN      →  planner creates a BuildPlan with parallel waves
 *   3. EXECUTE   →  builder agents execute each wave
 *   4. VERIFY    →  verifier runs tests + build
 *        │
 *        ├─ all pass  → done ✓
 *        └─ issues    → back to PLAN with failure context (loop)
 *
 * The PLAN → EXECUTE → VERIFY loop runs up to maxIterations times.
 * Each iteration, the planner receives the verifier's diagnostics
 * and creates a targeted fix plan instead of rebuilding from scratch.
 */
import { join } from "node:path";
import type { Api, Model } from "@mariozechner/pi-ai";
import { AuthStorage, ModelRegistry } from "@mariozechner/pi-coding-agent";
import { GitOps } from "./git.js";
import {
  discoverAgents,
  runSubagent,
  runSubagentsParallel,
  type AgentDefinition,
  type RunSubagentOptions,
} from "./subagents/runner.js";
import type {
  AgentConfig,
  BuildPlan,
  BuildStep,
  GoalAnalysis,
  RunResult,
  StepResult,
  TaskSpec,
  VerificationResult,
} from "./types.js";

// ── JSON Extraction ─────────────────────────────────────────

function extractJson<T>(output: string): T | null {
  // Try ```json blocks first
  const fenced = output.match(/```json\s*\n([\s\S]*?)\n```/);
  if (fenced) {
    try { return JSON.parse(fenced[1]) as T; } catch { /* fall through */ }
  }
  // Try raw JSON
  const raw = output.match(/(\{[\s\S]*\})/);
  if (raw) {
    try { return JSON.parse(raw[1]) as T; } catch { /* fall through */ }
  }
  return null;
}

// ── Orchestrator ────────────────────────────────────────────

export async function orchestrate(task: TaskSpec, config: AgentConfig): Promise<RunResult> {
  const cwd = config.workDir;
  const maxIterations = config.maxIterations ?? 3;
  const commits: string[] = [];
  const errors: string[] = [];
  const allStepResults: StepResult[] = [];

  // ── Git setup ──
  const git = new GitOps(cwd);
  git.init();

  const slug = task.description
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40);
  const branch = task.branch ?? `feat/${slug}`;
  git.createBranch(branch);

  // ── Set up model providers ──
  const authStorage = AuthStorage.create();
  if (config.apiKey) authStorage.setRuntimeApiKey("anthropic", config.apiKey);
  const modelRegistry = ModelRegistry.create(authStorage);

  // Register GLM/Z.AI key if provided (Pi SDK has built-in zai provider)
  if (config.glmApiKey) {
    authStorage.setRuntimeApiKey("zai", config.glmApiKey);
    const zaiModels = modelRegistry.getAll().filter((m) => m.provider === "zai");
    console.log(`  Z.AI: key set (${zaiModels.length} built-in models available)`);
  }

  // Resolve default model
  const modelSpec = config.model ?? "claude-sonnet-4-5";
  let defaultModel: Model<Api> | undefined;
  if (modelSpec.includes("/")) {
    const [prov, id] = modelSpec.split("/", 2);
    defaultModel = modelRegistry.find(prov, id);
  } else {
    defaultModel = modelRegistry.getAll().find((m) => m.id === modelSpec);
  }
  if (!defaultModel) throw new Error(`Default model not found: ${modelSpec}`);

  // ── Discover agents ──
  // Look for agents in workspace AND project root
  const extraAgentDirs: string[] = [];
  if (config.projectRoot) {
    const { join } = await import("node:path");
    extraAgentDirs.push(join(config.projectRoot, ".pi", "agents"));
  }
  const agents = discoverAgents(cwd, extraAgentDirs);
  const agentMap = new Map<string, AgentDefinition>();
  for (const a of agents) agentMap.set(a.name, a);

  const getAgent = (name: string): AgentDefinition => {
    const agent = agentMap.get(name);
    if (!agent) throw new Error(`Agent "${name}" not found. Available: ${agents.map((a) => a.name).join(", ")}`);
    return agent;
  };

  const sessionsDir = config.projectRoot ? join(config.projectRoot, "sessions") : undefined;

  const baseOpts: RunSubagentOptions = {
    cwd,
    authStorage,
    modelRegistry,
    defaultModel,
    maxTurns: config.maxTurnsPerAgent ?? 30,
    onOutput: (delta) => process.stdout.write(delta),
    sessionsDir,
  };

  console.log("=".repeat(60));
  console.log("  ORCHESTRATOR");
  console.log("=".repeat(60));
  console.log(`  Branch:      ${branch}`);
  console.log(`  Default model: ${defaultModel.provider}/${defaultModel.id}`);
  console.log(`  Agents:      ${agents.map((a) => a.name).join(", ")}`);
  console.log(`  Max retries: ${maxIterations}`);
  console.log("=".repeat(60));

  let goalAnalysis: GoalAnalysis | undefined;
  let buildPlan: BuildPlan | undefined;

  // ═══════════════════════════════════════════════════════════
  // PHASE 1: ANALYZE (runs once)
  // ═══════════════════════════════════════════════════════════

  console.log("\n▸ PHASE 1: ANALYZE\n");

  const taskPrompt = [
    `## Task`,
    task.description,
    ``,
    `## Language: ${task.language}`,
    task.testCommand ? `## Test command: ${task.testCommand}` : "",
    task.buildCommand ? `## Build command: ${task.buildCommand}` : "",
    ``,
    `Analyze this task and produce your JSON output.`,
  ].filter(Boolean).join("\n");

  const analysisResult = await runSubagent(getAgent("analyst"), taskPrompt, baseOpts);

  if (!analysisResult.success) {
    errors.push(`Analyst failed: ${analysisResult.error ?? "unknown"}`);
    return result(false, branch, commits, errors, allStepResults, 0, goalAnalysis, buildPlan);
  }

  goalAnalysis = extractJson<GoalAnalysis>(analysisResult.output) ?? undefined;
  if (!goalAnalysis) {
    errors.push("Analyst did not produce valid JSON output");
    return result(false, branch, commits, errors, allStepResults, 0, goalAnalysis, buildPlan);
  }

  commits.push(git.commit("chore: goal analysis complete"));
  console.log(`\n✓ Analysis: ${goalAnalysis.tests.length} tests, ${goalAnalysis.criteria.length} criteria\n`);

  // ═══════════════════════════════════════════════════════════
  // PLAN → EXECUTE → VERIFY LOOP
  // ═══════════════════════════════════════════════════════════

  let lastVerification: VerificationResult | undefined;
  let iteration = 0;

  for (iteration = 1; iteration <= maxIterations; iteration++) {
    const isRetry = iteration > 1;
    const tag = isRetry ? ` (retry ${iteration - 1})` : "";

    // ─── PLAN ────────────────────────────────────────────────

    console.log(`\n▸ PLAN${tag}\n`);

    const planPrompt = isRetry && lastVerification
      ? buildFixPlanPrompt(goalAnalysis, lastVerification, task)
      : buildInitialPlanPrompt(goalAnalysis, task);

    const planResult = await runSubagent(getAgent("planner"), planPrompt, baseOpts);

    if (!planResult.success) {
      errors.push(`Planner failed${tag}: ${planResult.error ?? "unknown"}`);
      continue; // try again next iteration with same context
    }

    buildPlan = extractJson<BuildPlan>(planResult.output) ?? undefined;
    if (!buildPlan?.waves?.length) {
      errors.push(`Planner produced invalid plan${tag}`);
      continue;
    }

    const totalSteps = buildPlan.waves.reduce((n, w) => n + w.length, 0);
    commits.push(git.commit(`chore: ${isRetry ? "fix" : "build"} plan (iteration ${iteration})`));
    console.log(`\n✓ Plan: ${buildPlan.waves.length} waves, ${totalSteps} steps\n`);

    // ─── EXECUTE ─────────────────────────────────────────────

    console.log(`\n▸ EXECUTE${tag}\n`);

    const iterationStepResults = await executeWaves(buildPlan, getAgent("builder"), baseOpts, git, commits, errors);
    allStepResults.push(...iterationStepResults);

    const passed = iterationStepResults.filter((r) => r.success).length;
    console.log(`\n✓ Execution: ${passed}/${iterationStepResults.length} steps succeeded\n`);

    // ─── VERIFY ──────────────────────────────────────────────

    console.log(`\n▸ VERIFY${tag}\n`);

    const verifyPrompt = buildVerifyPrompt(task, goalAnalysis, buildPlan, iterationStepResults);
    const verifyResult = await runSubagent(getAgent("verifier"), verifyPrompt, baseOpts);

    lastVerification = extractJson<VerificationResult>(verifyResult.output) ?? undefined;
    commits.push(git.commit(`chore: verification (iteration ${iteration})`));

    // ─── Check result ────────────────────────────────────────

    if (!lastVerification) {
      // Couldn't parse structured output — check for text markers
      const textPassed = verifyResult.output.includes("VERIFICATION COMPLETE");
      if (textPassed) {
        console.log(`\n✓ All checks passed on iteration ${iteration}\n`);
        return result(true, branch, commits, [], allStepResults, iteration, goalAnalysis, buildPlan, true, true);
      }
      errors.push(`Verifier output not parseable (iteration ${iteration})`);
      continue;
    }

    if (lastVerification.testsPassed && lastVerification.buildPassed) {
      console.log(`\n✓ All checks passed on iteration ${iteration}\n`);
      return result(true, branch, commits, [], allStepResults, iteration, goalAnalysis, buildPlan, true, true);
    }

    // Still have issues — log and loop
    const issueCount = lastVerification.remainingIssues.length;
    const fixCount = lastVerification.fixes.length;
    console.log(`\n⟳ Iteration ${iteration}: ${fixCount} fixed, ${issueCount} remaining — ${iteration < maxIterations ? "re-planning..." : "max iterations reached"}\n`);

    if (lastVerification.fixes.length > 0) {
      console.log("  Fixed:");
      for (const fix of lastVerification.fixes) {
        console.log(`    ✓ ${fix}`);
      }
    }
    if (lastVerification.remainingIssues.length > 0) {
      console.log("  Remaining:");
      for (const issue of lastVerification.remainingIssues) {
        console.log(`    ✗ ${issue.description}`);
      }
    }
  }

  // ── Exhausted iterations ──

  const finalTestsPassed = lastVerification?.testsPassed ?? false;
  const finalBuildPassed = lastVerification?.buildPassed ?? false;

  if (lastVerification?.remainingIssues.length) {
    for (const issue of lastVerification.remainingIssues) {
      errors.push(`Unresolved: ${issue.description} (${issue.rootCause})`);
    }
  }

  // ── Push if requested ──

  if (task.pushOnComplete) {
    try { git.push(); } catch (err) {
      errors.push(`Push failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const success = finalTestsPassed && finalBuildPassed && errors.length === 0;
  console.log("\n" + "=".repeat(60));
  console.log(`  ${success ? "✓ SUCCESS" : "✗ FAILED"} after ${iteration - 1} iteration(s)`);
  console.log("=".repeat(60));

  return result(success, branch, commits, errors, allStepResults, iteration - 1, goalAnalysis, buildPlan, finalTestsPassed, finalBuildPassed);
}

// ═══════════════════════════════════════════════════════════
// Prompt Builders
// ═══════════════════════════════════════════════════════════

function buildInitialPlanPrompt(goal: GoalAnalysis, task: TaskSpec): string {
  return [
    `## Mode: Initial Plan`,
    ``,
    `## Goal Analysis`,
    "```json",
    JSON.stringify(goal, null, 2),
    "```",
    ``,
    `## Language: ${task.language}`,
    `## Test command: ${goal.verifyCommand}`,
    task.buildCommand ? `## Build command: ${task.buildCommand}` : "",
    ``,
    `Create a build plan with parallel execution waves. Output your JSON.`,
  ].filter(Boolean).join("\n");
}

function buildFixPlanPrompt(goal: GoalAnalysis, verification: VerificationResult, task: TaskSpec): string {
  return [
    `## Mode: Fix Plan`,
    ``,
    `The previous build attempt had issues. The verifier fixed some things but these remain:`,
    ``,
    `## Remaining Issues`,
    "```json",
    JSON.stringify(verification.remainingIssues, null, 2),
    "```",
    ``,
    `## What the verifier already fixed`,
    verification.fixes.map((f) => `- ${f}`).join("\n") || "- (nothing)",
    ``,
    `## Test status: ${verification.testsPassed ? "PASSING" : "FAILING"}`,
    `## Build status: ${verification.buildPassed ? "PASSING" : "FAILING"}`,
    ``,
    `## Original Goal`,
    "```json",
    JSON.stringify(goal, null, 2),
    "```",
    ``,
    `## Language: ${task.language}`,
    `## Test command: ${goal.verifyCommand}`,
    task.buildCommand ? `## Build command: ${task.buildCommand}` : "",
    ``,
    `Create a TARGETED fix plan. Only address the remaining issues.`,
    `Read the existing code first to understand the current state.`,
    `Output your JSON.`,
  ].filter(Boolean).join("\n");
}

function buildVerifyPrompt(task: TaskSpec, goal: GoalAnalysis, plan: BuildPlan, stepResults: StepResult[]): string {
  return [
    `## Project`,
    `Language: ${task.language}`,
    `Test command: ${goal.verifyCommand}`,
    `Build command: ${task.buildCommand ?? "npm run build"}`,
    ``,
    `## What was built`,
    plan.summary,
    ``,
    `## Steps completed`,
    stepResults.map((r) => `- ${r.stepId}: ${r.success ? "✓" : "✗"}`).join("\n"),
    ``,
    `Run the full test suite and build. Fix simple issues yourself.`,
    `For anything you can't fix, describe it precisely in remainingIssues so the planner can create a fix plan.`,
    `Output your JSON result.`,
  ].join("\n");
}

// ═══════════════════════════════════════════════════════════
// Wave Execution
// ═══════════════════════════════════════════════════════════

async function executeWaves(
  plan: BuildPlan,
  builderAgent: AgentDefinition,
  baseOpts: RunSubagentOptions,
  git: GitOps,
  commits: string[],
  errors: string[]
): Promise<StepResult[]> {
  const stepResults: StepResult[] = [];

  for (let waveIdx = 0; waveIdx < plan.waves.length; waveIdx++) {
    const wave = plan.waves[waveIdx];
    const parallel = wave.length > 1 ? " (parallel)" : "";
    console.log(`  Wave ${waveIdx + 1}/${plan.waves.length} — ${wave.length} step(s)${parallel}`);

    if (wave.length === 1) {
      const step = wave[0];
      const sr = await executeStep(builderAgent, step, baseOpts);
      stepResults.push(sr);

      if (sr.success) {
        commits.push(git.commit(`${commitPrefix(step)}: ${step.description}`));
      } else {
        errors.push(`Step "${step.id}" failed: ${sr.error ?? "unknown"}`);
        commits.push(git.commit(`wip: ${step.id} (incomplete)`));
      }
    } else {
      const tasks = wave.map((step) => ({ agent: builderAgent, prompt: step.prompt }));
      const results = await runSubagentsParallel(tasks, baseOpts);

      for (let i = 0; i < wave.length; i++) {
        const step = wave[i];
        const sub = results[i];
        stepResults.push({
          stepId: step.id,
          success: sub.success,
          output: sub.output,
          filesChanged: step.files,
          error: sub.error,
        });
        if (!sub.success) {
          errors.push(`Step "${step.id}" failed: ${sub.error ?? "unknown"}`);
        }
      }

      commits.push(git.commit(`feat: wave ${waveIdx + 1} (${wave.map((s) => s.id).join(", ")})`));
    }
  }

  return stepResults;
}

async function executeStep(agent: AgentDefinition, step: BuildStep, opts: RunSubagentOptions): Promise<StepResult> {
  const r = await runSubagent(agent, step.prompt, opts);
  return {
    stepId: step.id,
    success: r.success,
    output: r.output,
    filesChanged: step.files,
    error: r.error,
  };
}

function commitPrefix(step: BuildStep): string {
  const d = step.description.toLowerCase();
  if (d.includes("test")) return "test";
  if (d.includes("init") || d.includes("scaffold") || d.includes("config")) return "chore";
  if (d.includes("refactor")) return "refactor";
  if (d.includes("fix")) return "fix";
  return "feat";
}

// ═══════════════════════════════════════════════════════════
// Result Builder
// ═══════════════════════════════════════════════════════════

function result(
  success: boolean,
  branch: string,
  commits: string[],
  errors: string[],
  stepResults: StepResult[],
  iterations: number,
  goalAnalysis?: GoalAnalysis,
  plan?: BuildPlan,
  testsPassed = false,
  buildPassed = false,
): RunResult {
  return {
    success,
    branch,
    commits,
    testsPassed,
    buildPassed,
    summary: success
      ? `Built successfully on branch ${branch} in ${iterations} iteration(s) (${commits.length} commits)`
      : `Failed after ${iterations} iteration(s) with ${errors.length} error(s) on branch ${branch}`,
    errors,
    plan,
    goalAnalysis,
    stepResults,
    iterations,
  };
}
