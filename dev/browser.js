// Runs Chrome in the background for the tests and screenshots. Needs Node 22 or later, no packages.
// Set CHROME to the browser's path if it is not found.
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const wait = ms => new Promise(r => setTimeout(r, ms));
const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && fs.existsSync(p));

// Waits for a started program to print something matching the pattern.
function output(stream, pattern, what) {
  return new Promise((ok, no) => {
    let text = '';
    const timer = setTimeout(() => no(Error(what + ' did not start. ' + text.slice(-500))), 20000);
    stream.on('data', d => { text += d; const m = pattern.exec(text); if (m) { clearTimeout(timer); ok(m[1]); } });
  });
}

// Starts the test server and Chrome. open() gives a separate page with its own settings.
async function start() {
  if (!chrome) throw Error('Chrome was not found. Set CHROME to its path.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'launcher-'));
  const server = spawn(process.execPath, [path.join(__dirname, 'serve.js')], { env: Object.assign({}, process.env, { PORT: '0' }) });
  const browser = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', '--hide-scrollbars', '--no-first-run', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--user-data-dir=' + profile, 'about:blank']);
  const kill = () => { server.kill(); browser.kill(); };
  process.on('exit', kill);
  const [url, address] = await Promise.all([output(server.stdout, /(http:\S+)/, 'The test server'), output(browser.stderr, /listening on (ws:\S+)/, 'Chrome')]);
  const ws = new WebSocket(address), waiting = {}, listeners = {};
  let n = 0;
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (waiting[d.id]) { waiting[d.id](d); delete waiting[d.id]; } else if (listeners[d.sessionId]) listeners[d.sessionId](d);
  };
  const call = (method, params = {}, sessionId) => new Promise((ok, no) => {
    waiting[++n] = d => d.error ? no(Error(method + ': ' + d.error.message)) : ok(d.result);
    ws.send(JSON.stringify({ id: n, method, params, sessionId }));
  });

  // before: code that runs in the page ahead of the launcher's own.
  async function open(before) {
    const { browserContextId } = await call('Target.createBrowserContext');
    const { targetId } = await call('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => call(method, params, sessionId), page = { errors: [], requests: [] };
    let loaded = () => {};
    listeners[sessionId] = d => {
      if (d.method === 'Runtime.exceptionThrown') page.errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
      if (d.method === 'Network.requestWillBeSent') page.requests.push(d.params.request.url);
      if (d.method === 'Page.loadEventFired') loaded();
    };
    const load = async (method, params) => { const done = new Promise(r => { loaded = r; }); await send(method, params); await done; };
    await Promise.all([send('Runtime.enable'), send('Network.enable'), send('Page.enable'), send('Emulation.setFocusEmulationEnabled', { enabled: true }),
      send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })]);
    if (before) await send('Page.addScriptToEvaluateOnNewDocument', { source: before });
    await load('Page.navigate', { url });
    return Object.assign(page, {
      send,
      reload: () => load('Page.reload'),
      // Runs a function in the page and returns its result.
      run: async (fn, ...args) => {
        const r = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      },
      close: () => call('Target.disposeBrowserContext', { browserContextId })
    });
  }
  async function stop() {
    await call('Browser.close').catch(() => {});
    server.kill(); await wait(500);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
  return { url, open, stop };
}
module.exports = { start, wait };
