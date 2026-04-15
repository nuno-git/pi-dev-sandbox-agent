#!/usr/bin/env node
/**
 * CLI entrypoint for the one-shot TDD agent.
 *
 * Usage:
 *   oneshot --task task.json                    # Run locally
 *   oneshot --task task.json --container        # Run in Docker
 *   oneshot --task "Build a REST API" --lang ts # Inline task
 */
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runOneShotAgent } from "./agent.js";
import { runInContainer } from "./container.js";
import type { AgentConfig, TaskSpec } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
/** Project root = parent of dist/ where the CLI lives */
const PROJECT_ROOT = resolve(__dirname, "..");

function parseArgs(argv: string[]): {
  task?: TaskSpec;
  taskFile?: string;
  container: boolean;
  workDir: string;
  model?: string;
  thinkingLevel?: string;
  allowNetwork: boolean;
  skillPaths: string[];
  push: boolean;
  glmKey?: string;
} {
  const args = argv.slice(2);
  const result: ReturnType<typeof parseArgs> = {
    container: false,
    workDir: resolve(process.cwd(), "workspace"),
    allowNetwork: false,
    skillPaths: [],
    push: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const next = args[i + 1];

    switch (arg) {
      case "--task":
        if (next?.endsWith(".json")) {
          result.taskFile = next;
        } else if (next) {
          // Inline task description — need --lang too
          result.task = {
            description: next,
            language: "typescript",
          };
        }
        i++;
        break;
      case "--lang":
        if (result.task) result.task.language = next;
        i++;
        break;
      case "--container":
        result.container = true;
        break;
      case "--workdir":
        result.workDir = resolve(next);
        i++;
        break;
      case "--model":
        result.model = next;
        i++;
        break;
      case "--thinking":
        result.thinkingLevel = next;
        i++;
        break;
      case "--network":
        result.allowNetwork = true;
        break;
      case "--skills":
        result.skillPaths.push(resolve(next));
        i++;
        break;
      case "--push":
        result.push = true;
        break;
      case "--glm-key":
        result.glmKey = next;
        i++;
        break;
      case "--help":
        printHelp();
        process.exit(0);
    }
  }

  return result;
}

function printHelp(): void {
  console.log(`
oneshot-tdd-agent — One-shot TDD coding agent

Usage:
  oneshot --task <file.json>                  Run from task file
  oneshot --task "description" --lang <lang>  Run inline task
  oneshot --task <file.json> --container      Run in Docker sandbox

Options:
  --task <file|desc>   Task JSON file or inline description
  --lang <language>    Language (default: typescript)
  --container          Run in Docker container (sandboxed)
  --workdir <path>     Working directory (default: cwd)
  --model <id>         Default model: "provider/id" or just "id"
                       e.g. "glm-coding/glm-4.5-air", "claude-sonnet-4-5"
  --thinking <level>   off|minimal|low|medium|high (default: medium)
  --glm-key <key>      GLM Coding API key (or set GLM_API_KEY env)
  --network            Allow network in container (default: blocked)
  --skills <path>      Additional skill directory (repeatable)
  --push               Push to remote on completion
  --help               Show this help

Models:
  Each agent in .pi/agents/*.md specifies its own model.
  Default config uses GLM-4.5-air (fast) for analyst/planner
  and GLM-5.1 (powerful) for builder/verifier.
  Override per-agent by editing the frontmatter in .pi/agents/.

Environment:
  ANTHROPIC_API_KEY    For Claude models
  GLM_API_KEY          For GLM Coding models (Z.AI)

Task JSON format:
  {
    "description": "Build a REST API for managing todos",
    "language": "typescript",
    "skills": ["api-design", "testing"],
    "testCommand": "npm test",
    "buildCommand": "npm run build"
  }

Example:
  mkdir workspace && cd workspace
  oneshot --task "Build a CLI calculator" --lang typescript
  `);
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv);

  // Load task
  let task: TaskSpec;
  if (parsed.taskFile) {
    const content = readFileSync(resolve(parsed.taskFile), "utf-8");
    task = JSON.parse(content) as TaskSpec;
  } else if (parsed.task) {
    task = parsed.task;
  } else {
    console.error("Error: --task is required. Use --help for usage.");
    process.exit(1);
  }

  if (parsed.push) task.pushOnComplete = true;

  // Ensure workdir exists
  mkdirSync(parsed.workDir, { recursive: true });

  const config: AgentConfig = {
    workDir: parsed.workDir,
    projectRoot: PROJECT_ROOT,
    model: parsed.model,
    thinkingLevel: parsed.thinkingLevel as AgentConfig["thinkingLevel"],
    apiKey: process.env.ANTHROPIC_API_KEY,
    glmApiKey: parsed.glmKey ?? process.env.GLM_API_KEY,
    skillPaths: parsed.skillPaths,
  };

  console.log("=".repeat(60));
  console.log("  oneshot-tdd-agent");
  console.log("=".repeat(60));
  console.log(`  Task:      ${task.description}`);
  console.log(`  Language:  ${task.language}`);
  console.log(`  Mode:      ${parsed.container ? "containerized" : "local"}`);
  console.log(`  WorkDir:   ${config.workDir}`);
  console.log("=".repeat(60));
  console.log();

  if (parsed.container) {
    const { exitCode } = await runInContainer(task, config, {
      allowNetwork: parsed.allowNetwork,
    });
    process.exit(exitCode);
  }

  const result = await runOneShotAgent(task, config);

  console.log();
  console.log("=".repeat(60));
  console.log("  RESULT");
  console.log("=".repeat(60));
  console.log(`  Success:   ${result.success}`);
  console.log(`  Branch:    ${result.branch}`);
  console.log(`  Commits:   ${result.commits.length}`);
  console.log(`  Tests:     ${result.testsPassed ? "PASSED" : "UNKNOWN"}`);
  console.log(`  Build:     ${result.buildPassed ? "PASSED" : "UNKNOWN"}`);
  if (result.plan) {
    const totalSteps = result.plan.waves.reduce((n, w) => n + w.length, 0);
    console.log(`  Plan:      ${result.plan.waves.length} waves, ${totalSteps} steps`);
  }
  console.log(`  Steps:     ${result.stepResults.filter((r) => r.success).length}/${result.stepResults.length} passed`);
  console.log(`  Iterations: ${result.iterations}`);
  if (result.errors.length > 0) {
    console.log(`  Errors:`);
    result.errors.forEach((e) => console.log(`    - ${e}`));
  }
  console.log(`  Summary:   ${result.summary}`);
  console.log("=".repeat(60));

  process.exit(result.success ? 0 : 1);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
