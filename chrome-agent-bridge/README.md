# Antigravity Browser Bridge

A Manifest V3 Chrome Extension + zero-dependency Node.js Bridge (HTTP + WebSocket + MCP) that lets Antigravity control your real, logged-in Chrome browser with human-like timing and actions for LinkedIn, ReKrute, and any website.

## 1. Load the Chrome Extension
1. Open Chrome and go to `chrome://extensions/`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select:
   `c:\Users\Legion\Downloads\Challenge finding job\chrome-agent-bridge\extension`
4. Pin **Antigravity Browser Bridge** to your toolbar. You can click it anytime to see live logs or press **Pause AI**.

## 2. Start the Local Bridge
```powershell
cd "c:\Users\Legion\Downloads\Challenge finding job\chrome-agent-bridge"
node bridge/server.mjs
```
The bridge listens on `http://127.0.0.1:3847` (WebSocket at `ws://127.0.0.1:3847/ws`).
Once running, the extension badge turns green (`ON`).

## 3. CLI Usage (Used by Antigravity or Terminal)
```powershell
node bridge/cli.mjs status
node bridge/cli.mjs navigate '{"url":"https://www.linkedin.com/jobs/"}'
node bridge/cli.mjs get_page
node bridge/cli.mjs click '{"agentId":12}'
node bridge/cli.mjs type '{"agentId":5,"text":"Software Engineer","pressEnter":true}'
node bridge/cli.mjs extract '{"mode":"linkedin_jobs"}'
node bridge/cli.mjs extract '{"mode":"rekrute_jobs"}'
```

## 4. Optional MCP Server Config
You can also register `bridge/mcp.mjs` as a stdio MCP server in Antigravity:
- Command: `node`
- Args: `["c:\\Users\\Legion\\Downloads\\Challenge finding job\\chrome-agent-bridge\\bridge\\mcp.mjs"]`
