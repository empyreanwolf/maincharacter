import { createServer, type Server } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { buildMcp } from "./mcp.js";
import { readLimited } from "./body.js";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const body = async (req: import("node:http").IncomingMessage) => { const s = (await readLimited(req, 8 * 1024 * 1024)).toString("utf8"); return s ? JSON.parse(s) : undefined; };

/** The MCP over streamable HTTP at /mcp (for ChatGPT and other remote clients). With a token, every request must send `Authorization: Bearer <token>`.
 *  Stateless: each request gets its own MCP server, so nothing is kept between calls. */
export function startHttp(api: string, port: number, token?: string): Server {
  const srv = createServer(async (req, res) => {
    try {
      if (!(req.url ?? "").split("?")[0].match(/^\/mcp\/?$/)) { res.writeHead(404).end(); return; }
      // with no token only this machine may talk to it: a web page cannot trick the browser into reaching it under another name (DNS rebinding)
      if (!token && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? "")) { res.writeHead(403).end(); return; }
      if (token && !same((req.headers.authorization ?? "").replace(/^Bearer /i, ""), token)) { res.writeHead(401, { "www-authenticate": "Bearer" }).end(); return; }
      if (req.method !== "POST") { res.writeHead(405, { allow: "POST" }).end(); return; }
      const t = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => void t.close());
      await buildMcp(api, { remote: true }).connect(t); await t.handleRequest(req, res, await body(req));
    } catch (e) { if (!res.headersSent) res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ error: String((e as Error).message) })); }
  });
  return srv.listen(port, "127.0.0.1");
}

if (process.argv[1] && /mcp-http\.(ts|js)$/.test(process.argv[1])) {
  const port = Number(process.env.MCP_PORT ?? 8789), token = process.env.MCP_TOKEN;
  startHttp(process.env.MAINCHARACTER_API ?? "http://127.0.0.1:8788", port, token).on("listening", () => console.log(`maincharacter MCP on http://127.0.0.1:${port}/mcp  ${token ? "(token required)" : "(NO TOKEN: do not expose this publicly)"}`));
}
