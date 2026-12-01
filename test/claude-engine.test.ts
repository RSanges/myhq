import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import os from "node:os";
import {
  buildClaudeArgs,
  ClaudeEngine,
  runEnv,
  builtInTools,
  expandMcpServers,
  expandPlaceholders,
  parseStreamLine,
  writeMcpConfig,
} from "../src/server/claude-engine";
import type { RunEvent, RunInput } from "../src/server/engine";
import { LocalEngine } from "../src/server/engine";

function parseFixture(name: string): RunEvent[] {
  return fs
    .readFileSync(path.join(import.meta.dirname, "fixtures", name), "utf8")
    .split("\n")
    .flatMap(parseStreamLine);
}

// Real output of `claude -p ... --output-format stream-json --verbose` (CLI
// 2.1.183, 2026-11-02), with machine paths replaced: a SessionStart hook
// message, init, two api_retry messages, a synthetic assistant message and a
// result flagged is_error with subtype "success" (expired login).
test("parses a real failed run: start, text, end failed with zero usage", () => {
  const events = parseFixture("stream-json-auth-error.jsonl");
  assert.deepEqual(
    events.map((e) => e.type),
    ["start", "text", "end"],
  );
  const start = events[0] as Extract<RunEvent, { type: "start" }>;
  assert.equal(start.model, "claude-haiku-4-5-20251001");
  assert.deepEqual(start.mcpServers, [{ name: "hq", status: "pending" }]);
  const end = events[2] as Extract<RunEvent, { type: "end" }>;
  assert.equal(end.status, "failed");
  assert.equal(end.reason, "success");
  assert.match(end.summary, /401/);
  assert.equal(end.costUsd, 0);
});

// Real output of a successful run (CLI 2.1.183, haiku, 2026-11-02) through
// the runner: init with only the hq tools, thinking_tokens and
// rate_limit_event messages (ignored), one hq_task_update call, its result, the
// final text and the result with usage and cost. Machine paths and account
// details replaced.
test("parses a real run with a tool call, its result, and usage and cost", () => {
  const events = parseFixture("stream-json-tool-run.jsonl");
  assert.deepEqual(
    events.map((e) => e.type),
    ["start", "tool_call", "tool_result", "text", "end"],
  );
  const start = events[0] as Extract<RunEvent, { type: "start" }>;
  assert.deepEqual(start.mcpServers, [{ name: "hq", status: "connected" }]);
  assert.ok(start.tools.every((tool) => tool.startsWith("mcp__hq__")));
  assert.deepEqual(events[1], {
    type: "tool_call",
    id: "toolu_01WqrtjSwMeVa6Rbnk5cLvTK",
    name: "mcp__hq__hq_task_update",
    input: { status: "done", note: "Smoke test probe run completed" },
  });
  assert.deepEqual(events[2], {
    type: "tool_result",
    toolUseId: "toolu_01WqrtjSwMeVa6Rbnk5cLvTK",
    isError: false,
    content: '{"updated":1}',
  });
  assert.deepEqual(events[4], {
    type: "end",
    status: "done",
    reason: "success",
    summary: "OK",
    usage: { inputTokens: 20, outputTokens: 231, cacheCreationInputTokens: 8323, cacheReadInputTokens: 8061 },
    costUsd: 0.019270100000000002,
  });
});

test("an error result fails the run with its errors as summary", () => {
  const [end] = parseStreamLine(
    JSON.stringify({ type: "result", subtype: "error_max_budget_usd", is_error: true, errors: ["budget exceeded"], total_cost_usd: 0.3 }),
  );
  assert.deepEqual(end, {
    type: "end",
    status: "failed",
    reason: "error_max_budget_usd",
    summary: "budget exceeded",
    usage: { inputTokens: 0, outputTokens: 0, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 },
    costUsd: 0.3,
  });
});

test("ignores blank, non-JSON and unknown lines", () => {
  assert.deepEqual(parseStreamLine(""), []);
  assert.deepEqual(parseStreamLine("not json"), []);
  assert.deepEqual(parseStreamLine('{"type":"rate_limit_event"}'), []);
});

test("builds the claude command line", () => {
  const input = {
    prompt: "Do it.",
    model: "sonnet",
    rolePath: "/h/rooms/demo/roles/scout.md",
    mcpConfigPath: "/h/data/runs/1.mcp.json",
    allowedTools: ["WebSearch", "mcp__hq__*"],
    maxBudgetUsd: 2,
  } as RunInput;
  const args = buildClaudeArgs(input);
  assert.deepEqual(args.slice(0, 15), [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--model",
    "sonnet",
    "--append-system-prompt-file",
    "/h/rooms/demo/roles/scout.md",
    "--mcp-config",
    "/h/data/runs/1.mcp.json",
    "--strict-mcp-config",
    "--setting-sources",
    "project,local",
    "--exclude-dynamic-system-prompt-sections",
    "--tools",
  ]);
  assert.deepEqual(args.slice(15, 20), ["WebSearch", "--allowedTools", "WebSearch", "mcp__hq__*", "--disallowedTools"]);
  assert.deepEqual(args.slice(-2), ["--max-budget-usd", "2"]);
  assert.ok(!args.includes("--max-turns"));
  assert.ok(!args.includes("--effort"), "no effort: the CLI's default");
});

// A command line is capped (32,767 characters on Windows): a prompt that carries
// a full mailbox and a room brief is longer, and the process then fails to start
// (`spawn ENAMETOOLONG`). The prompt goes to stdin, so the arguments do not grow with it.
test("the prompt is not an argument: the command line does not grow with it", () => {
  const prompt = "A long message of the mailbox. ".repeat(4000);
  const input = {
    prompt,
    model: "sonnet",
    rolePath: "/h/rooms/demo/roles/scout.md",
    mcpConfigPath: "/h/data/runs/1.mcp.json",
    allowedTools: ["WebSearch", "mcp__hq__*"],
    maxBudgetUsd: 2,
  } as RunInput;
  assert.ok(prompt.length > 100_000);
  const args = buildClaudeArgs(input);
  assert.ok(!args.includes(prompt));
  assert.deepEqual(args, buildClaudeArgs({ ...input, prompt: "Do it." }));
});

test("an agent's effort is passed as --effort", () => {
  const args = buildClaudeArgs({ allowedTools: ["mcp__hq__*"], maxBudgetUsd: 1, effort: "low" } as RunInput);
  assert.deepEqual(args.slice(args.indexOf("--effort"), args.indexOf("--effort") + 2), ["--effort", "low"]);
});

test("an agent's cache duration becomes CLAUDE_CODE_PROMPT_CACHE_TTL", () => {
  assert.deepEqual(runEnv({ cacheTtl: "5m" }), { CLAUDE_CODE_PROMPT_CACHE_TTL: "5m" });
  assert.deepEqual(runEnv({}), {});
});

test("only whitelisted built-in tools are available", () => {
  assert.deepEqual(builtInTools(["WebSearch", "Bash(git *)", "Bash(npm test)", "mcp__hq__*"]), ["WebSearch", "Bash"]);
  const args = buildClaudeArgs({ allowedTools: ["mcp__hq__*"], maxBudgetUsd: 1 } as RunInput);
  assert.deepEqual(args.slice(args.indexOf("--tools"), args.indexOf("--tools") + 2), ["--tools", ""]);
});

test("an agent's deny list and extra directories are added to the command line", () => {
  const args = buildClaudeArgs({
    allowedTools: ["Read", "Bash(git *)"],
    disallowedTools: ["Bash(git push *)", "Bash(vercel *)"],
    addDirs: ["/repos/target"],
    maxBudgetUsd: 1,
  } as RunInput);
  assert.deepEqual(args.slice(args.indexOf("--add-dir"), args.indexOf("--add-dir") + 2), ["--add-dir", "/repos/target"]);
  const denied = args.slice(args.indexOf("--disallowedTools") + 1, args.indexOf("--max-budget-usd"));
  assert.ok(denied.includes("Bash(git push *)"));
  assert.equal(denied.filter((tool) => tool === "Bash(vercel *)").length, 1);
  const tools = buildClaudeArgs({ allowedTools: ["mcp__hq__hq_submit"], tools: ["Read", "Glob"], maxBudgetUsd: 1 } as RunInput);
  assert.deepEqual(tools.slice(tools.indexOf("--tools"), tools.indexOf("--tools") + 3), ["--tools", "Read", "Glob"]);
});

test("LocalEngine is a skeleton that throws", async () => {
  const iterator = new LocalEngine().run({} as RunInput)[Symbol.asyncIterator]();
  await assert.rejects(iterator.next(), /not implemented/);
});

// --- Placeholders in the MCP servers of a room ---------------------------------

test("placeholders are expanded in env values and args, nowhere else", () => {
  const env = { HQ_EXT_ID: "abc", HQ_EXT_SECRET: "s3cr3t" };
  const servers = expandMcpServers(
    {
      reddit: {
        command: "npx",
        args: ["-y", "reddit-mcp", "--id=${HQ_EXT_ID}"],
        env: { CLIENT_ID: "${HQ_EXT_ID}", BOTH: "${HQ_EXT_ID}:${HQ_EXT_SECRET}", PLAIN: "x" },
      },
      remote: {
        type: "http",
        url: "https://example.com/${HQ_EXT_ID}",
        headers: { Authorization: "Bearer ${HQ_EXT_SECRET}" },
      },
    },
    env,
  );
  assert.deepEqual(servers.reddit, {
    command: "npx",
    args: ["-y", "reddit-mcp", "--id=abc"],
    env: { CLIENT_ID: "abc", BOTH: "abc:s3cr3t", PLAIN: "x" },
  });
  assert.deepEqual(servers.remote, {
    type: "http",
    url: "https://example.com/${HQ_EXT_ID}",
    headers: { Authorization: "Bearer ${HQ_EXT_SECRET}" },
  });
});

test("a missing or empty variable is an error naming it, without any value", () => {
  assert.throws(
    () => expandPlaceholders("${HQ_EXT_NOPE}", { HQ_EXT_OTHER: "leaked?" }, "reddit.env.CLIENT_ID"),
    (error: unknown) => {
      const message = (error as Error).message;
      assert.match(message, /HQ_EXT_NOPE/);
      assert.match(message, /reddit\.env\.CLIENT_ID/);
      assert.doesNotMatch(message, /leaked/);
      return true;
    },
  );
  assert.throws(() => expandPlaceholders("${HQ_EXT_EMPTY}", { HQ_EXT_EMPTY: " " }, "x"), /HQ_EXT_EMPTY/);
  // Text that is not a placeholder is left alone.
  assert.equal(expandPlaceholders("$HQ_X ${} ${1A} plain", {}, "x"), "$HQ_X ${} ${1A} plain");
});

test("writeMcpConfig writes the expanded values, and nothing when a variable is missing", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "myhq-mcp-"));
  const file = path.join(dir, "1.mcp.json");
  const extraServers = { reddit: { command: "npx", env: { CLIENT_ID: "${HQ_EXT_ID}" } } };
  const hqEnv = { HQ_RUN_ID: "1" };
  assert.throws(
    () => writeMcpConfig({ file, repoRoot: process.cwd(), hqEnv, extraServers, env: {} }),
    /HQ_EXT_ID/,
  );
  assert.equal(fs.existsSync(file), false);
  writeMcpConfig({ file, repoRoot: process.cwd(), hqEnv, extraServers, env: { HQ_EXT_ID: "abc" } });
  const written = JSON.parse(fs.readFileSync(file, "utf8")) as {
    mcpServers: Record<string, { env: Record<string, string> }>;
  };
  assert.equal(written.mcpServers.reddit!.env.CLIENT_ID, "abc");
  assert.deepEqual(written.mcpServers.hq!.env, hqEnv);
});

test("a CLI that stays alive after its result is stopped, and the run ends on that result", { skip: process.platform === "win32" }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "myhq-engine-"));
  const bin = path.join(dir, "fake-claude.cjs");
  const result = { type: "result", subtype: "success", is_error: false, result: "Done.", total_cost_usd: 0.01, usage: { input_tokens: 1, output_tokens: 2 } };
  // Prints its result, then keeps running as if a process it started held its stdout.
  fs.writeFileSync(bin, `#!${process.execPath}\nprocess.stdout.write(${JSON.stringify(JSON.stringify(result) + "\n")});\nsetInterval(() => undefined, 1000);\n`);
  fs.chmodSync(bin, 0o755);
  const engine = new ClaudeEngine(bin, 200);
  const controller = new AbortController();
  const startedAt = Date.now();
  const input: RunInput = {
    runId: 1,
    room: "demo",
    agentId: "scout",
    prompt: "Do it.",
    model: "sonnet",
    rolePath: path.join(dir, "role.md"),
    allowedTools: [],
    mcpConfigPath: path.join(dir, "mcp.json"),
    maxBudgetUsd: 1,
    workDir: dir,
    env: { PATH: process.env.PATH ?? "" },
    signal: controller.signal,
  };
  const events: RunEvent[] = [];
  for await (const event of engine.run(input)) events.push(event);
  assert.ok(Date.now() - startedAt < 5_000, "the run ended soon after its result");
  const end = events.find((event) => event.type === "end");
  assert.equal(end?.type === "end" ? end.status : null, "done");
  assert.equal(end?.type === "end" ? end.summary : null, "Done.");
});
