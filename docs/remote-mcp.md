# Using the maincharacter MCP from Claude and ChatGPT

The same tools work in both. Only the way they connect differs.

## Claude desktop (on your PC, no web address needed)
Add this to `claude_desktop_config.json`, with the real path:
```json
{ "mcpServers": { "maincharacter": { "command": "npx", "args": ["tsx", "server/mcp.ts"], "cwd": "C:/path/to/maincharacter", "env": { "MAINCHARACTER_API": "http://127.0.0.1:8788" } } } }
```
Start the editor first with `npm run serve`.

## ChatGPT (and any remote client)
ChatGPT runs in the cloud, so it needs a public HTTPS address.

1. `npm run serve` (the editor and API).
2. `MCP_TOKEN=<a long random secret> npm run mcp:http` (MCP at `http://127.0.0.1:8789/mcp`).
3. Expose port 8789 with a tunnel (for example `cloudflared tunnel --url http://127.0.0.1:8789` or `ngrok http 8789`), or host it.
4. In ChatGPT, add a custom MCP connector with the URL `https://<your-tunnel>/mcp` and the token as the Bearer token.

**Always set `MCP_TOKEN` when the address is public.** Without it anyone with the link can change your cutouts. The server warns when no token is set.

## Image AI
Set `GEMINI_API_KEY` where `npm run serve` runs to turn on view generation. The key stays on the server and is never sent to the editor or to an MCP client. Set `GEMINI_IMAGE_MODEL` if the default image model name is not available to you.

## What the tools change
Cutout tools (`import_view`, `chop_character`, `generate_views`, `set_cutout`) write only the cutout files in `cutouts/<id>/`. Character stats still go through `propose_character`, which waits for you to accept in the editor.

## Changes are proposals

`set_cutout` does not save. It validates the cutout and queues a proposal; the editor's Cutout tab shows what changes (e.g. `front/head pivot`, `walk numbers`) with Accept / Reject. `chop_character` refuses a view that already has parts, so hand edits are never overwritten. Without `MCP_TOKEN`, the HTTP server only answers requests addressed to localhost.
