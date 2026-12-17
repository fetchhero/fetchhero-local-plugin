import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

import {
  DEFAULT_ENDPOINT,
  MAX_LINE_BYTES,
  createBridge,
  parseSseEvents,
  resolveEndpoint,
} from "../bridge.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");

function makeBuffers() {
  const out = [];
  const err = [];
  return {
    out,
    err,
    stdout: { write: (chunk) => out.push(chunk) },
    stderr: { write: (chunk) => err.push(chunk) },
  };
}

test("resolveEndpoint accepts default and valid 127.0.0.1 /mcp endpoints", () => {
  assert.equal(resolveEndpoint().href, DEFAULT_ENDPOINT);
  assert.equal(
    resolveEndpoint("http://127.0.0.1:9999/mcp").href,
    "http://127.0.0.1:9999/mcp"
  );
});

test("resolveEndpoint rejects non-loopback, https, bad paths, queries, and credentials", () => {
  for (const bad of [
    "https://127.0.0.1:8765/mcp",
    "http://example.com:8765/mcp",
    "http://localhost:8765/mcp",
    "http://127.0.0.1/mcp",
    "http://127.0.0.1:8765/other",
    "http://127.0.0.1:8765/mcp?foo=bar",
    "http://127.0.0.1:8765/mcp#frag",
    "http://user:pass@127.0.0.1:8765/mcp",
    "not-a-url",
  ]) {
    assert.throws(() => resolveEndpoint(bad), /invalid local MCP endpoint/);
  }
});

test("bridge forwards JSON-RPC, persists Mcp-Session-Id, and writes JSON responses", async () => {
  const calls = [];
  const { out, err, stdout, stderr } = makeBuffers();

  const fetchImpl = async (url, init) => {
    calls.push({ url: url.href, headers: init.headers, body: init.body });
    if (calls.length === 1) {
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { ok: true } }), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Mcp-Session-Id": "session-abc",
        },
      });
    }
    return new Response(
      JSON.stringify({ jsonrpc: "2.0", id: 2, result: { tools: [] } }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  };

  const bridge = createBridge({ token: "tok-123", fetchImpl, stdout, stderr });
  await bridge.handleLine(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }));
  await bridge.handleLine(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }));

  assert.equal(err.length, 0);
  assert.equal(bridge.getSessionId(), "session-abc");
  assert.equal(calls[0].headers.Authorization, "Bearer tok-123");
  assert.equal(calls[0].headers["Mcp-Session-Id"], undefined);
  assert.equal(calls[1].headers["Mcp-Session-Id"], "session-abc");
  assert.deepEqual(
    out.map((line) => JSON.parse(line)),
    [
      { jsonrpc: "2.0", id: 1, result: { ok: true } },
      { jsonrpc: "2.0", id: 2, result: { tools: [] } },
    ]
  );
});

test("bridge parses SSE responses and skips HTTP 202 notifications", async () => {
  const { out, stdout, stderr } = makeBuffers();
  let step = 0;

  const fetchImpl = async () => {
    step += 1;
    if (step === 1) {
      return new Response(null, { status: 202 });
    }
    const sse = [
      ": keepalive",
      "",
      'event: message\ndata: {"jsonrpc":"2.0","id":7,"result":{"chunks":[]}}',
      "",
    ].join("\n");
    return new Response(sse, {
      status: 200,
      headers: { "Content-Type": "text/event-stream; charset=utf-8" },
    });
  };

  const bridge = createBridge({ token: "tok-123", fetchImpl, stdout, stderr });
  await bridge.handleLine(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }));
  await bridge.handleLine(JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call" }));

  assert.equal(out.length, 1);
  assert.deepEqual(JSON.parse(out[0]), { jsonrpc: "2.0", id: 7, result: { chunks: [] } });
});

test("bridge returns clear JSON-RPC errors on missing token, HTTP 401/402, and ECONNREFUSED", async () => {
  const missing = makeBuffers();
  const unconfigured = createBridge({ token: "", stdout: missing.stdout, stderr: missing.stderr });
  await unconfigured.handleLine(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }));
  assert.match(JSON.parse(missing.out[0]).error.message, /token is not configured/i);

  const authFail = makeBuffers();
  const badAuth = createBridge({
    token: "bad",
    fetchImpl: async () => new Response("Unauthorized", { status: 401 }),
    stdout: authFail.stdout,
    stderr: authFail.stderr,
  });
  await badAuth.handleLine(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "initialize" }));
  assert.match(JSON.parse(authFail.out[0]).error.message, /HTTP 401/);

  const refused = makeBuffers();
  const offline = createBridge({
    token: "tok",
    fetchImpl: async () => {
      const err = new TypeError("fetch failed");
      err.cause = { code: "ECONNREFUSED" };
      throw err;
    },
    stdout: refused.stdout,
    stderr: refused.stderr,
  });
  await offline.handleLine(JSON.stringify({ jsonrpc: "2.0", id: 3, method: "initialize" }));
  assert.match(JSON.parse(refused.out[0]).error.message, /FetchHero is not running/i);
});

test("bridge drops requests larger than 64 KiB and logs to stderr", async () => {
  const { out, err, stdout, stderr } = makeBuffers();
  const bridge = createBridge({
    token: "tok",
    fetchImpl: async () => {
      throw new Error("should not call fetch");
    },
    stdout,
    stderr,
  });

  await bridge.handleLine("a".repeat(MAX_LINE_BYTES + 1));
  assert.equal(out.length, 0);
  assert.match(err[0], /exceeds 64 KiB/);
});

test("parseSseEvents ignores invalid frames and extracts valid JSON payloads", () => {
  const events = parseSseEvents(
    'data: not-json\r\n\r\ndata: {"a":1}\r\n\r\nevent: msg\r\ndata: {"b":2}\r\n\r\n'
  );
  assert.deepEqual(events, ['{"a":1}', '{"b":2}']);
});

test("all platform manifests parse as valid JSON and reference bridge.mjs cleanly", () => {
  const manifests = [
    "plugin.json",
    "mcp.json",
    ".agents/plugins/marketplace.json",
    ".claude-plugin/plugin.json",
    ".claude-plugin/marketplace.json",
    ".mcp.json",
    "gemini-extension.json",
    "mcpb/manifest.json",
  ];

  for (const relPath of manifests) {
    const raw = readFileSync(resolve(REPO_ROOT, relPath), "utf8");
    assert.doesNotThrow(() => JSON.parse(raw), `Invalid JSON in ${relPath}`);
  }

  const claudePlugin = JSON.parse(
    readFileSync(resolve(REPO_ROOT, ".claude-plugin/plugin.json"), "utf8")
  );
  assert.equal(claudePlugin.name, "fetchhero");
  assert.equal(claudePlugin.userConfig.fetchhero_mcp_token.sensitive, true);

  const claudeMcp = JSON.parse(readFileSync(resolve(REPO_ROOT, ".mcp.json"), "utf8"));
  assert.equal(claudeMcp.mcpServers.fetchhero.command, "node");
  assert.deepEqual(claudeMcp.mcpServers.fetchhero.args, [
    "${CLAUDE_PLUGIN_ROOT}/bridge.mjs",
  ]);

  const mcpbManifest = JSON.parse(
    readFileSync(resolve(REPO_ROOT, "mcpb/manifest.json"), "utf8")
  );
  assert.equal(mcpbManifest.tools_generated, true);
  assert.equal(mcpbManifest.tools, undefined);
});
