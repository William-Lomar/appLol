import "server-only";
import { parseOpgg } from "./parse";

const ENDPOINT = process.env.OPGG_MCP_URL ?? "https://mcp-api.op.gg/mcp";
const CLIENT_APP = "LoL Painel/1.0";

type McpResponse = {
  result?: {
    content?: { type: string; text?: string }[];
    isError?: boolean;
  };
  error?: { message?: string };
};

/** Calls one OP.GG MCP tool over JSON-RPC and returns the parsed result. */
export async function callOpgg<T>(
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: { client_app: CLIENT_APP, ...args } },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) {
    throw new Error(`OP.GG ${name}: HTTP ${res.status}`);
  }

  let body: McpResponse;
  const raw = await res.text();
  if (raw.startsWith("event:") || raw.startsWith("data:")) {
    // Server-sent events: take the last data line.
    const data = raw
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .pop();
    body = JSON.parse(data ?? "{}");
  } else {
    body = JSON.parse(raw);
  }

  if (body.error) throw new Error(`OP.GG ${name}: ${body.error.message}`);
  const text = body.result?.content?.find((c) => c.type === "text")?.text ?? "";
  if (body.result?.isError) throw new Error(`OP.GG ${name}: ${text.slice(0, 300)}`);
  return parseOpgg<T>(text);
}
