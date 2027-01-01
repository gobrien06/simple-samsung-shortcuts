// Draws the artwork in dev/art.svg to PNG files in art/. The TV shows images smoothly but stutters on vector art.
// Run after changing artwork or device colours: node dev/bake.js
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const root = path.join(__dirname, '..');
const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && fs.existsSync(p));
if (!chrome) throw Error('Chrome was not found. Set CHROME to its path.');
const iconsOnly = process.argv.includes('--icons-only');
const svg = fs.readFileSync(path.join(__dirname, 'art.svg'), 'utf8'), css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const colours = css.split('\n').filter(l => /^\.[\w., ]+\{ --a:/.test(l)).join('\n');
const ids = [...svg.matchAll(/symbol id="art-(\w+)"/g)].map(m => m[1]);
const page = `<style>${colours} body{margin:0;background:transparent} .p{position:absolute;overflow:hidden;border-radius:28px;
background:radial-gradient(80% 100% at 92% 0%,var(--c),transparent),radial-gradient(100% 120% at 5% 100%,var(--a),transparent),var(--b)}
.p svg{position:absolute} .g{position:absolute;left:1400px;width:1400px;height:900px;background:radial-gradient(1304px 900px at 1304px 0,var(--b),transparent);
clip-path:path(evenodd,'M0 0H1400V900H0Z M-344 200H780a28 28 0 0 1 28 28V820a28 28 0 0 1 -28 28H-344Z')}
.f{position:absolute;width:1920px;height:1080px;background:radial-gradient(1100px 820px at 1750px 60px,var(--c),transparent 78%),radial-gradient(1300px 900px at 1500px 700px,var(--b),transparent 80%),radial-gradient(1200px 900px at 120px 1000px,var(--b),transparent 80%)}
.h{clip-path:path(evenodd,'M0 0H1920V1080H0Z M204 200H1300a28 28 0 0 1 28 28V820a28 28 0 0 1 -28 28H204a28 28 0 0 1 -28 -28V228a28 28 0 0 1 28 -28Z')}</style>${svg}` + ids.map((id, i) =>
  `<div class="p ${id}" style="left:0;top:${i * 660}px;width:1152px;height:648px"><svg style="left:288px;top:162px;width:576px;height:324px"><use href="#art-${id}"/></svg></div>` +
  `<div class="p ${id}" style="left:1160px;top:${i * 660}px;width:200px;height:200px"><svg style="left:0;top:0;width:200px;height:200px"><use href="#art-${id}"/></svg></div>` +
  `<div class="g ${id}" style="top:${i * 910}px"></div>` +
  `<div class="f h ${id}" style="left:2850px;top:${i * 1100}px"></div><div class="f ${id}" style="left:4800px;top:${i * 1100}px"></div>`).join('');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-')), html = path.join(dir, 'p.html'); fs.writeFileSync(html, '<!DOCTYPE html>' + page);
  const p = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + path.join(dir, 'profile'), 'file:///' + html.replace(/\\/g, '/')]);
  const port = await new Promise((ok, no) => { p.stderr.on('data', d => { const m = /127\.0\.0\.1:(\d+)/.exec(d); if (m) ok(m[1]); }); setTimeout(() => no(Error('Chrome did not start')), 15000).unref(); });
  await new Promise(r => setTimeout(r, 1200));
  const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl), wait = {}; let n = 0;
  await new Promise(r => { ws.onopen = r; }); ws.onmessage = m => { const d = JSON.parse(m.data); if (wait[d.id]) wait[d.id](d); };
  const send = (method, params) => new Promise((ok, no) => { wait[++n] = d => d.error ? no(Error(d.error.message)) : ok(d.result); ws.send(JSON.stringify({ id: n, method, params })); });
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  const shot = async (name, x, y, width, height) => {
    const webp = name.endsWith('.webp');   // much smaller, for the large soft backdrops
    const r = await send('Page.captureScreenshot', { format: webp ? 'webp' : 'png', quality: webp ? 95 : undefined, captureBeyondViewport: true, clip: { x, y, width, height, scale: 1 } });
    fs.writeFileSync(path.join(root, 'art', name), Buffer.from(r.data, 'base64'));
  };
  for (let i = 0; i < ids.length; i++) { await shot(ids[i] + '-big.png', 0, i * 660, 1152, 648); await shot(ids[i] + '.png', 1160, i * 660, 200, 200);
    if (iconsOnly) continue; // retain existing cached ambient artwork when only device illustrations changed
    await shot(ids[i] + '-glow.png', 1400, i * 910, 1400, 900);
    // Glass look: a full-screen backdrop with the video opening, and the piece that fills the opening.
    await shot(ids[i] + '-glass.webp', 2850, i * 1100, 1920, 1080); await shot(ids[i] + '-fill.webp', 4800 + 175, i * 1100 + 199, 1154, 650); }
  await send('Browser.close').catch(() => {}); console.log('Drew ' + ids.join(', ')); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
