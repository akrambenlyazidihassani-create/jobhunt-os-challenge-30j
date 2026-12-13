# MailPulse – Gmail Email Read-Tracker Extension

A Manifest V3 Chrome Extension + zero-dependency Node.js tracking pixel server to know if your sent Gmail emails were opened/read.

## 1. Load the Chrome Extension
1. Open Chrome and go to `chrome://extensions/`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select:
   `c:\Users\Legion\Downloads\Challenge finding job\email-read-tracker\extension`

## 2. Start the Tracking Server
```powershell
cd "c:\Users\Legion\Downloads\Challenge finding job\email-read-tracker"
node server/index.mjs
```
The server runs on `http://127.0.0.1:3849`.

## 3. Important: Tracking External Recipients
- `http://127.0.0.1:3849` works for local testing on your machine.
- For **external recipients** (recruiters, HR) to trigger the 1x1 read pixel when they open your email, expose port `3849` with a free HTTPS tunnel (such as `cloudflared tunnel --url http://127.0.0.1:3849` or `ngrok http 3849`) and paste the generated `https://...` URL into the **MailPulse** extension popup -> **Save**.
- Note: Some email clients block or proxy external images by default.
