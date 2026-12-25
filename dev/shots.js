// Takes the README screenshots from the PC simulation. Usage: node dev/shots.js (uses Chrome)
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const root = path.join(__dirname, '..'), out = path.join(root, 'docs'), chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const home = { v: 7, slots: { 1: 'ps5', 2: 'switch', 3: 'steamdeck', 4: 'appletv' }, set: { 1: true, 2: true, 3: true, 4: true }, order: [4, 2, 3, 1], last: 4 };
const wait = ms => new Promise(r => setTimeout(r, ms));
const click = (list, text) => `[].find.call(document.querySelectorAll('${list}'), e => e.textContent.indexOf('${text}') >= 0).click()`;
// name, settings, steps to run in the page
const shots = [
  ['home', {}, []],
  ['switch', { last: 2 }, []],
  ['light', { theme: 'light', last: 3 }, []],
  ['settings', {}, [click('#menu li', 'General')]],
  ['devices', {}, [click('#menu li', 'Inputs'), click('.row', 'HDMI 2')]],
  ['arrange', {}, [click('#menu li', 'General'), click('.row', 'Arrange')]]
];
(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, 'serve.js')]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shots-'));
  const p = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', '--hide-scrollbars', '--user-data-dir=' + path.join(dir, 'profile'), 'about:blank']);
  const stop = () => { server.kill(); p.kill(); };
  process.on('exit', stop);
  const port = await new Promise((ok, no) => { p.stderr.on('data', d => { const m = /127\.0\.0\.1:(\d+)/.exec(d); if (m) ok(m[1]); }); setTimeout(() => no(Error('Chrome did not start')), 15000).unref(); });
  await wait(1000);
  const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = {}; let n = 0;
  await new Promise(r => { ws.onopen = r; }); ws.onmessage = m => { const d = JSON.parse(m.data); if (waiting[d.id]) waiting[d.id](d); };
  const send = (method, params) => new Promise((ok, no) => { waiting[++n] = d => d.error ? no(Error(d.error.message)) : ok(d.result); ws.send(JSON.stringify({ id: n, method, params })); });
  const run = async code => { const r = await send('Runtime.evaluate', { expression: code }); if (r.exceptionDetails) throw Error(code + ': ' + r.exceptionDetails.exception.description); };
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  fs.mkdirSync(out, { recursive: true });
  await send('Page.navigate', { url: 'http://localhost:8137/' }); await wait(1000);
  for (const [name, extra, steps] of shots) {
    await run(`localStorage.setItem('launcher', ${JSON.stringify(JSON.stringify(Object.assign({}, home, extra)))})`);
    await send('Page.navigate', { url: 'http://localhost:8137/' }); await wait(1200);
    for (const step of steps) { await run(step); await wait(500); }
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(r.data, 'base64'));
  }
  console.log('Saved ' + shots.map(s => s[0]).join(', ')); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
