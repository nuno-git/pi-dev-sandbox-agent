/**
 * Subagent runner — spawns isolated Pi agent sessions for focused subtasks.
 *
 * Each subagent gets its own in-memory session with:
 * - A scoped system prompt (loaded from .pi/agents/*.md)
 * - A configurable tool set
 * - A turn limit
 * - Full streaming output capture
 *
 * Supports any model provider registered on the ModelRegistry
 * (Anthropic, GLM, OpenAI-compatible, etc.)
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Model, Api } from "@mariozechner/pi-ai";
import {
  type AuthStorage as AuthStorageType,
  type ModelRegistry as ModelRegistryType,
  createAgentSession,
  createCodingTools,
  createReadOnlyTools,
  DefaultResourceLoader,
  SessionManager,
  SettingsManager,
} from "@mariozechner/pi-coding-agent";

// ── Agent Definition ────────────────────────────────────────

export interface AgentDefinition {
  name: string;
  description: string;
  tools?: string[];
  /** Model ID — resolved via modelRegistry at runtime */
  model?: string;
  systemPrompt: string;
  source: "project" | "user";
  filePath: string;
}

// ── Agent Discovery ─────────────────────────────────────────

function parseFrontmatter(content: string): { frontmatter: Record<string, string>; body: string } {
  const match = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) return { frontmatter: {}, body: content };

  const fm: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const colon = line.indexOf(":");
    if (colon > 0) {
      fm[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
    }
  }
  return { frontmatter: fm, body: match[2] };
}

export function discoverAgents(cwd: string, extraDirs?: string[]): AgentDefinition[] {
  const agents: AgentDefinition[] = [];
  const dirs = [
    join(cwd, ".pi", "agents"),
    ...(extraDirs ?? []),
  ];

  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.name.endsWith(".md")) continue;
      const filePath = join(dir, entry.name);
      const content = readFileSync(filePath, "utf-8");
      const { frontmatter, body } = parseFrontmatter(content);

      if (!frontmatter.name || !frontmatter.description) continue;

      agents.push({
        name: frontmatter.name,
        description: frontmatter.description,
        tools: frontmatter.tools?.split(",").map((t) => t.trim()).filter(Boolean),
        model: frontmatter.model,
        systemPrompt: body.trim(),
        source: "project",
        filePath,
      });
    }
  }
  return agents;
}

// ── Subagent Execution ──────────────────────────────────────

export interface SubagentResult {
  agentName: string;
  output: string;
  success: boolean;
  turnCount: number;
  error?: string;
}

export interface RunSubagentOptions {
  cwd: string;
  /** Pre-configured AuthStorage (with API keys already set) */
  authStorage: AuthStorageType;
  /** Pre-configured ModelRegistry (with providers already registered) */
  modelRegistry: ModelRegistryType;
  /** Resolved default model to use when agent doesn't specify one */
  defaultModel: Model<Api>;
  maxTurns?: number;
  onOutput?: (delta: string) => void;
  /** Custom directory for session logs (default: ~/.pi/agent/sessions/) */
  sessionsDir?: string;
}

/** Run a single subagent with an in-process Pi session. */
export async function runSubagent(
  agent: AgentDefinition,
  prompt: string,
  options: RunSubagentOptions
): Promise<SubagentResult> {
  const { cwd, authStorage, modelRegistry, defaultModel, maxTurns = 30, onOutput, sessionsDir } = options;

  // Resolve model: agent-specific or default
  // Agent model field can be "provider/id" (e.g. "glm-coding/glm-4.5-air") or just "id"
  let model: Model<Api> = defaultModel;
  if (agent.model) {
    const found = resolveModel(modelRegistry, agent.model);
    if (found) {
      model = found;
    } else {
      console.warn(`[${agent.name}] Model "${agent.model}" not found in registry, using default`);
    }
  }

  // Tools
  const tools = resolveTools(agent.tools ?? ["read", "bash", "edit", "write"], cwd);

  // Resource loader with system prompt
  const loader = new DefaultResourceLoader({
    cwd,
    systemPromptOverride: () => agent.systemPrompt,
  });
  await loader.reload();

  // Session
  const { session } = await createAgentSession({
    cwd,
    model,
    thinkingLevel: model.reasoning ? "medium" : "off",
    tools,
    resourceLoader: loader,
    sessionManager: sessionsDir ? SessionManager.create(cwd, sessionsDir) : SessionManager.create(cwd),
    settingsManager: SettingsManager.inMemory({
      compaction: { enabled: true },
      retry: { enabled: true, maxRetries: 2 },
    }),
    authStorage,
    modelRegistry,
  });

  let output = "";
  let turnCount = 0;
  let consecutiveErrors = 0;
  const MAX_CONSECUTIVE_ERRORS = 5;

  session.subscribe((event) => {
    if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
      const delta = event.assistantMessageEvent.delta;
      output += delta;
      onOutput?.(delta);
    }
    if (event.type === "tool_execution_end") {
      if (event.isError) {
        consecutiveErrors++;
        const errorPreview = (event.result?.content ?? [])
          .filter((p: any) => p.type === "text")
          .map((p: any) => p.text)
          .join("")
          .slice(0, 200) || "unknown error";
        console.error(`  [${agent.name}] Tool error (${event.toolName}): ${errorPreview}`);
        if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
          console.error(`  [${agent.name}] Aborting: ${consecutiveErrors} consecutive tool errors (stuck in loop)`);
          output += `\nSTEP FAILED: Aborted after ${consecutiveErrors} consecutive tool errors`;
          session.abort();
        }
      } else {
        consecutiveErrors = 0;
      }
    }
    if (event.type === "turn_end") {
      turnCount++;
      if (turnCount >= maxTurns) {
        session.abort();
      }
    }
  });

  try {
    await session.prompt(prompt);
    session.dispose();

    const success = !output.includes("STEP FAILED") && !output.includes("VERIFICATION FAILED");
    return { agentName: agent.name, output, success, turnCount };
  } catch (err) {
    session.dispose();
    const errorMsg = err instanceof Error ? err.message : String(err);
    return {
      agentName: agent.name,
      output: output + `\n\nError: ${errorMsg}`,
      success: false,
      turnCount,
      error: errorMsg,
    };
  }
}

/** Run multiple subagents in parallel, all sharing the same cwd. */
export async function runSubagentsParallel(
  agents: Array<{ agent: AgentDefinition; prompt: string }>,
  options: RunSubagentOptions
): Promise<SubagentResult[]> {
  const MAX_CONCURRENCY = 4;
  const results: SubagentResult[] = new Array(agents.length);
  let nextIndex = 0;

  const workers = Array.from({ length: Math.min(MAX_CONCURRENCY, agents.length) }, async () => {
    while (true) {
      const idx = nextIndex++;
      if (idx >= agents.length) return;
      const { agent, prompt } = agents[idx];
      const prefix = `[${agent.name}] `;
      results[idx] = await runSubagent(agent, prompt, {
        ...options,
        onOutput: (delta) => options.onOutput?.(prefix + delta),
      });
    }
  });

  await Promise.all(workers);
  return results;
}

// ── Helpers ─────────────────────────────────────────────────

function resolveTools(toolNames: string[], cwd: string) {
  const hasWrite = toolNames.some((t) => ["edit", "write", "bash"].includes(t));
  if (hasWrite) return createCodingTools(cwd);
  return createReadOnlyTools(cwd);
}

/** Resolve a model by "provider/id" or search all providers for "id". */
function resolveModel(registry: ModelRegistryType, spec: string): Model<Api> | undefined {
  if (spec.includes("/")) {
    const [provider, id] = spec.split("/", 2);
    return registry.find(provider, id);
  }
  // Search all models for a matching ID
  return registry.getAll().find((m) => m.id === spec);
}
