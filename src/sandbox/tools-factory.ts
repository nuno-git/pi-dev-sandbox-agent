/**
 * Assemble a set of AgentTools that route to the sandbox daemon.
 *
 * Returns only the tools whose names appear in `allowed`. This is the
 * replacement for runner.ts's `resolveTools()` when sandbox mode is on —
 * and it honors the frontmatter tool list precisely instead of collapsing
 * it to "all write tools or all read tools".
 */
import {
  createBashTool,
  createEditTool,
  createFindTool,
  createGrepTool,
  createLsTool,
  createReadTool,
  createWriteTool,
} from "@mariozechner/pi-coding-agent";

import type { SandboxClient } from "./client.js";
import {
  SANDBOX_CWD_SENTINEL,
  createRemoteBashOps,
  createRemoteEditOps,
  createRemoteFindOps,
  createRemoteGrepOps,
  createRemoteLsOps,
  createRemoteReadOps,
  createRemoteWriteOps,
} from "./remote-ops.js";

// Mixed tool types — pi's AgentTool has a generic schema per tool, so TS can't
// infer a useful union. `any[]` is fine: pi's internal registry accepts them.
export function buildSandboxTools(client: SandboxClient, allowed: string[]): any[] {
  const cwd = SANDBOX_CWD_SENTINEL;
  const want = new Set(allowed.map((t) => t.trim()).filter(Boolean));
  const tools: any[] = [];

  if (want.has("read")) tools.push(createReadTool(cwd, { operations: createRemoteReadOps(client) }));
  if (want.has("write")) tools.push(createWriteTool(cwd, { operations: createRemoteWriteOps(client) }));
  if (want.has("edit")) tools.push(createEditTool(cwd, { operations: createRemoteEditOps(client) }));
  if (want.has("ls")) tools.push(createLsTool(cwd, { operations: createRemoteLsOps(client) }));
  if (want.has("grep")) tools.push(createGrepTool(cwd, { operations: createRemoteGrepOps(client) }));
  if (want.has("find")) tools.push(createFindTool(cwd, { operations: createRemoteFindOps(client) }));
  if (want.has("bash")) tools.push(createBashTool(cwd, { operations: createRemoteBashOps(client) }));

  return tools;
}
