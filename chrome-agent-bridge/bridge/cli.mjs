const BASE_URL = process.env.BRIDGE_URL || 'http://127.0.0.1:3847';

async function main() {
  const [, , cmd, arg1, arg2] = process.argv;

  if (!cmd || cmd === '--help' || cmd === '-h') {
    console.log(`Usage:
  node bridge/cli.mjs status
  node bridge/cli.mjs tabs
  node bridge/cli.mjs history
  node bridge/cli.mjs pause
  node bridge/cli.mjs resume
  node bridge/cli.mjs <action> [jsonParams]
  node bridge/cli.mjs command <action> [jsonParams]

Examples:
  node bridge/cli.mjs navigate '{"url":"https://www.linkedin.com/jobs/"}'
  node bridge/cli.mjs get_page
  node bridge/cli.mjs click '{"agentId":12}'
  node bridge/cli.mjs type '{"agentId":5,"text":"Software Engineer","pressEnter":true}'
  node bridge/cli.mjs extract '{"mode":"linkedin_jobs"}'
  node bridge/cli.mjs extract '{"mode":"rekrute_jobs"}'
`);
    process.exit(0);
  }

  let res;
  if (cmd === 'status' || cmd === 'tabs' || cmd === 'history') {
    res = await fetch(`${BASE_URL}/${cmd}`);
  } else if (cmd === 'pause' || cmd === 'resume') {
    res = await fetch(`${BASE_URL}/${cmd}`, { method: 'POST' });
  } else {
    const action = cmd === 'command' ? arg1 : cmd;
    const rawParams = cmd === 'command' ? arg2 : arg1;
    let params = {};
    if (rawParams) {
      params = JSON.parse(rawParams);
    }
    res = await fetch(`${BASE_URL}/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, params }),
    });
  }

  const text = await res.text();
  console.log(text);
  if (!res.ok) process.exit(1);
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err.message }));
  process.exit(1);
});
