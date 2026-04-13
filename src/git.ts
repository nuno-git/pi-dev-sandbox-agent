/**
 * Git operations for the one-shot agent.
 * Everything flows through git — every phase gets a commit.
 */
import { execSync } from "node:child_process";

export class GitOps {
  constructor(private cwd: string) {}

  private run(cmd: string): string {
    return execSync(cmd, { cwd: this.cwd, encoding: "utf-8", timeout: 30_000 }).trim();
  }

  init(): void {
    try {
      this.run("git rev-parse --git-dir");
    } catch {
      this.run("git init");
    }
    // Ensure git identity is set for this repo
    try {
      this.run("git config user.email");
    } catch {
      this.run('git config user.email "agent@oneshot-tdd.local"');
      this.run('git config user.name "oneshot-tdd-agent"');
    }
    // Ensure there's at least one commit
    try {
      this.run("git rev-parse HEAD");
    } catch {
      this.run("git add -A");
      this.run('git commit --allow-empty -m "initial commit"');
    }
  }

  createBranch(name: string): void {
    try {
      this.run(`git checkout -b ${name}`);
    } catch {
      this.run(`git checkout ${name}`);
    }
  }

  stageAll(): void {
    this.run("git add -A");
  }

  commit(message: string): string {
    this.stageAll();
    // Check if there's anything to commit
    const status = this.run("git status --porcelain");
    if (!status) return this.getCurrentHash();
    this.run(`git commit -m ${JSON.stringify(message)}`);
    return this.getCurrentHash();
  }

  getCurrentHash(): string {
    return this.run("git rev-parse --short HEAD");
  }

  getCurrentBranch(): string {
    return this.run("git branch --show-current");
  }

  push(remote = "origin"): void {
    const branch = this.getCurrentBranch();
    this.run(`git push -u ${remote} ${branch}`);
  }

  diff(): string {
    return this.run("git diff HEAD");
  }

  log(n = 10): string {
    return this.run(`git log --oneline -${n}`);
  }
}
