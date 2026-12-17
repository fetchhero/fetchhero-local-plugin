#!/usr/bin/env node

import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

export const DEFAULT_ENDPOINT = "http://127.0.0.1:8765/mcp";
export const MAX_LINE_BYTES = 65_536;
export const REQUEST_TIMEOUT_MS = 90_000;

export function resolveEndpoint(configured) {
  if (!configured) {
    return new URL(DEFAULT_ENDPOINT);
  }
  let url;
  try {
    url = new URL(configured);
  } catch {
    throw new Error("FetchHero: invalid local MCP endpoint.");
  }
  if (
    url.protocol !== "http:" ||
    url.hostname !== "127.0.0.1" ||
    url.pathname !== "/mcp" ||
    !url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("FetchHero: invalid local MCP endpoint.");
  }
  return url;
}

export function formatJsonRpcError(id, message, code = -32000) {
  return JSON.stringify({
    jsonrpc: "2.0",
    id,
    error: { code, message },
  });
}

export function parseSseEvents(text) {
  const messages = [];
  const normalized = text.replace(/\r\n/g, "\n");
  for (const event of normalized.split("\n\n")) {
    const payload = event
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (!payload) continue;
    try {
      JSON.parse(payload);
      messages.push(payload);
    } catch {
      // Ignore non-JSON SSE frames such as comments or keep-alives.
    }
  }
  return messages;
}

export function describeHttpFailure(status) {
  if (status === 401) {
    return "FetchHero MCP rejected the client token (HTTP 401). Issue a fresh token in FetchHero Settings → AI Assistants.";
  }
  if (status === 402) {
    return "FetchHero MCP access requires an active FetchHero entitlement (HTTP 402). Open FetchHero to check your account status.";
  }
  if (status === 503) {
    return "FetchHero MCP is currently unavailable (HTTP 503). Make sure FetchHero is unlocked and Allow local MCP connections is enabled.";
  }
  return `FetchHero MCP rejected the request (HTTP ${status}).`;
}

export function describeNetworkFailure(error) {
  const code = error?.cause?.code ?? error?.code;
  if (code === "ECONNREFUSED") {
    return "FetchHero is not running or Local MCP is off. Open FetchHero on your Mac and enable Settings → AI Assistants → Allow local MCP connections.";
  }
  const detail = error instanceof Error ? error.message : String(error);
  return `FetchHero MCP is unavailable: ${detail}`;
}

export function createBridge({
  token,
  endpoint = DEFAULT_ENDPOINT,
  fetchImpl = globalThis.fetch,
  stdout = process.stdout,
  stderr = process.stderr,
  timeoutMs = REQUEST_TIMEOUT_MS,
} = {}) {
  const endpointUrl = resolveEndpoint(endpoint);
  let sessionId = null;

  const writeLine = (line) => {
    stdout.write(`${line}\n`);
  };

  async function handleLine(line) {
    if (!line) return;
    if (Buffer.byteLength(line, "utf8") > MAX_LINE_BYTES) {
      stderr.write("FetchHero: MCP request exceeds 64 KiB.\n");
      return;
    }

    let request;
    try {
      request = JSON.parse(line);
    } catch {
      return;
    }
    if (!request || typeof request !== "object" || Array.isArray(request)) {
      return;
    }

    const requestId = Object.prototype.hasOwnProperty.call(request, "id")
      ? request.id
      : undefined;

    if (!token) {
      if (requestId !== undefined) {
        writeLine(
          formatJsonRpcError(
            requestId,
            "FetchHero MCP token is not configured. Add your token from FetchHero Settings → AI Assistants."
          )
        );
      } else {
        stderr.write("FetchHero: set FETCHHERO_MCP_TOKEN for this client.\n");
      }
      return;
    }

    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (sessionId) {
      headers["Mcp-Session-Id"] = sessionId;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(endpointUrl, {
        method: "POST",
        headers,
        body: line,
        signal: controller.signal,
      });

      const returnedSessionId = response.headers.get("mcp-session-id");
      if (returnedSessionId) {
        sessionId = returnedSessionId;
      }

      if (response.status === 202) {
        return;
      }

      if (response.status >= 400) {
        if (requestId !== undefined) {
          writeLine(
            formatJsonRpcError(requestId, describeHttpFailure(response.status))
          );
        }
        return;
      }

      const contentType = response.headers.get("content-type") ?? "";
      const bodyText = await response.text();
      if (contentType.toLowerCase().startsWith("text/event-stream")) {
        for (const payload of parseSseEvents(bodyText)) {
          writeLine(payload);
        }
      } else if (bodyText.trim().length > 0) {
        writeLine(bodyText.trim());
      }
    } catch (error) {
      if (requestId !== undefined) {
        writeLine(formatJsonRpcError(requestId, describeNetworkFailure(error)));
      } else {
        stderr.write(`${describeNetworkFailure(error)}\n`);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    handleLine,
    getSessionId: () => sessionId,
  };
}

export async function runCli() {
  const token = process.env.FETCHHERO_MCP_TOKEN ?? "";
  let bridge;
  try {
    bridge = createBridge({
      token,
      endpoint: process.env.FETCHHERO_MCP_ENDPOINT,
    });
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
    return;
  }

  const rl = createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    await bridge.handleLine(line);
  }
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  await runCli();
}
