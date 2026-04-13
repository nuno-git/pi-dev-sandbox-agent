/**
 * Container runner — launches the agent inside Docker for sandboxed execution.
 *
 * Safety guarantees:
 * - Runs as non-root user
 * - Filesystem limited to mounted workspace
 * - Network disabled by default (--network=none)
 * - Resource limits (memory, CPU)
 * - Read-only root filesystem (workspace is writable)
 */
import { execSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { AgentConfig, TaskSpec } from "./types.js";

const IMAGE_NAME = "oneshot-tdd-agent";

export interface ContainerOptions {
  /** Allow network access (default: false) */
  allowNetwork?: boolean;
  /** Memory limit (default: "4g") */
  memoryLimit?: string;
  /** CPU limit (default: "2") */
  cpuLimit?: string;
  /** Extra docker run flags */
  extraFlags?: string[];
  /** Timeout in seconds (default: 600) */
  timeout?: number;
}

export function ensureImage(): void {
  try {
    execSync(`docker image inspect ${IMAGE_NAME}`, { stdio: "pipe" });
  } catch {
    console.log("[container] Building Docker image...");
    execSync(`docker build -t ${IMAGE_NAME} .`, { stdio: "inherit" });
  }
}

export async function runInContainer(
  task: TaskSpec,
  config: AgentConfig,
  options: ContainerOptions = {}
): Promise<{ exitCode: number; output: string }> {
  ensureImage();

  const workDir = resolve(config.workDir);
  if (!existsSync(workDir)) {
    throw new Error(`Workspace directory does not exist: ${workDir}`);
  }

  const {
    allowNetwork = false,
    memoryLimit = "4g",
    cpuLimit = "2",
    extraFlags = [],
    timeout = 600,
  } = options;

  const args: string[] = [
    "run",
    "--rm",
    // Resource limits
    `--memory=${memoryLimit}`,
    `--cpus=${cpuLimit}`,
    // Security
    "--read-only",
    "--tmpfs=/tmp:rw,noexec,nosuid,size=512m",
    "--tmpfs=/home/agent:rw,noexec,nosuid,size=256m",
    // Network isolation
    ...(allowNetwork ? [] : ["--network=none"]),
    // Mount workspace as writable
    `-v=${workDir}:/workspace`,
    // Pass API key
    ...(config.apiKey ? [`-e=ANTHROPIC_API_KEY=${config.apiKey}`] : ["-e=ANTHROPIC_API_KEY"]),
    // Extra flags
    ...extraFlags,
    // Image
    IMAGE_NAME,
    // Task as JSON arg
    "--task",
    JSON.stringify(task),
  ];

  return new Promise((resolvePromise) => {
    let output = "";
    const proc = spawn("docker", args, { stdio: ["pipe", "pipe", "pipe"] });

    const timer = setTimeout(() => {
      proc.kill("SIGTERM");
      setTimeout(() => proc.kill("SIGKILL"), 5000);
    }, timeout * 1000);

    proc.stdout?.on("data", (chunk: Buffer) => {
      const text = chunk.toString();
      process.stdout.write(text);
      output += text;
    });

    proc.stderr?.on("data", (chunk: Buffer) => {
      const text = chunk.toString();
      process.stderr.write(text);
      output += text;
    });

    proc.on("close", (code) => {
      clearTimeout(timer);
      resolvePromise({ exitCode: code ?? 1, output });
    });
  });
}
