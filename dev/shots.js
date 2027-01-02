// Takes the README screenshots from the PC simulation. Usage: node dev/shots.js [names]
const fs = require('fs'), path = require('path'), { start, wait } = require('./browser');
const out = path.join(__dirname, '..', 'docs');
const home = { v: 7, slots: { 1: 'ps5', 2: 'switch', 3: 'steamdeck', 4: 'appletv' }, set: { 1: true, 2: true, 3: true, 4: true }, order: [4, 2, 3, 1], last: 4 };
// name, settings, things to click as [where, text]
const shots = [
  ['home', {}, []],
  ['switch', { last: 2 }, []],
  ['light', { theme: 'light', last: 3 }, []],
  ['glass', { glass: true }, []],
  ['glass-light', { glass: true, theme: 'light', last: 2 }, []],
  ['glass-black', { glass: true, theme: 'black', last: 3 }, []],
  ['glass-ports', { glass: true }, [['#menu li', 'Inputs'], ['.row', 'Port Activity Monitor']]],
  ['glass-settings', { glass: true }, [['#menu li', 'Appearance']]],
  ['settings', {}, [['#menu li', 'General']]],
  ['devices', {}, [['#menu li', 'Inputs'], ['.row', 'HDMI 2']]],
  ['ports', {}, [['#menu li', 'Inputs'], ['.row', 'Port Activity Monitor']]],
  ['arrange', {}, [['#menu li', 'General'], ['.row', 'Arrange']]]
];
(async () => {
  const browser = await start();
  fs.mkdirSync(out, { recursive: true });
  const only = process.argv.slice(2);   // names, to retake just those
  for (const [name, extra, clicks] of shots.filter(s => !only.length || only.includes(s[0]))) {
    const page = await browser.open(`localStorage.setItem('launcher', ${JSON.stringify(JSON.stringify(Object.assign({}, home, extra)))})`);
    for (const c of clicks) await page.run((list, text) => { [].find.call(document.querySelectorAll(list), e => e.textContent.includes(text)).click(); }, ...c);
    if (name === 'ports' || name === 'glass-ports') {
      await page.run(() => { TV.dark = [2, 4]; });
      for (let i = 0; i < 300; i++) {
        if (await page.run(() => document.querySelector('#ports .card.on .text span')?.textContent === 'HDMI 4' && document.querySelector('#ports .card.on .state')?.textContent === 'Nothing detected')) break;
        await wait(100);
      }
    } else await wait(1200);
    const r = await page.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(r.data, 'base64'));
  }
  await browser.stop(); console.log('Saved ' + shots.map(s => s[0]).filter(s => !only.length || only.includes(s)).join(', ')); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
