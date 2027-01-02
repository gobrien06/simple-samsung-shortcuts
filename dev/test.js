// Tests the launcher in the PC simulation. Usage: node dev/test.js [words in the test's name]
// It cannot test the real TV: use TV-TEST.md for picture, speed and remote behaviour.
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm'), assert = require('assert'), { execFileSync } = require('child_process');
const { start, wait } = require('./browser');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const tests = [], test = (name, options, fn) => tests.push({ name, options, fn });

// Four devices in a chosen order. The simulated TV has ports 1 to 3 plugged in and calls port 1 "Apple TV".
const FOUR = { v: 7, slots: { 1: 'ps5', 2: 'switch', 3: 'steamdeck', 4: 'appletv' }, set: { 1: true, 2: true, 3: true, 4: true }, order: [4, 2, 3, 1], last: 4 };
const KEYS = { up: 38, down: 40, left: 37, right: 39, ok: 13, back: 27 };

// Runs in the page before the launcher. It controls what the page believes about being hidden,
// and ignores the browser's own hide event during reloads, which the launcher would take for the Home button.
function prepare(options) {
  if (!localStorage.getItem('ready')) {
    localStorage.setItem('ready', '1');
    if (options.raw !== undefined) localStorage.setItem('launcher', options.raw);
    else if (options.state) localStorage.setItem('launcher', JSON.stringify(options.state));
    Object.keys(options.store || {}).forEach(k => localStorage.setItem(k, JSON.stringify(options.store[k])));
  }
  // Lets a test move the clock forward. Kept across reloads, like a real clock.
  const realNow = Date.now; Date.now = () => realNow() + Number(localStorage.getItem('skip') || 0);
  window.skipTime = ms => localStorage.setItem('skip', Number(localStorage.getItem('skip') || 0) + ms);
  let hidden = false, ours = false;
  Object.defineProperty(document, 'hidden', { get: () => hidden });
  document.addEventListener('visibilitychange', e => { if (!ours) e.stopImmediatePropagation(); }, true);
  window.setHidden = value => { hidden = value; ours = true; document.dispatchEvent(new Event('visibilitychange')); ours = false; };
  if (options.fastMinutes) ['setTimeout', 'setInterval'].forEach(name => {
    const real = window[name]; window[name] = (fn, ms) => real(fn, ms >= 60000 ? ms / 200 : ms);
  });
  if (options.tv) {   // a stand-in for the TV's own functions, to test the part of tv.js that runs on the TV
    const log = window.tvLog = [], source = (number, editName) => ({ type: 'HDMI', number, editName });
    const lists = { connected: [source(4, 'Apple TV'), source(2, 'Switch'), { type: 'TV', number: 1 }], disconnected: [source(1, 'PS5'), source(3, '')] };
    let current = null;
    window.tvData = [];
    const app = { appInfo: { id: 'MinLaunch1.Launcher' }, exit: () => log.push('exit'), getRequestedAppControl: () => ({ appControl: { data: window.tvData } }) };
    window.tizen = {
      application: { getCurrentApplication: () => app, launch: id => log.push('launch ' + id) },
      systeminfo: { getPropertyValue: (name, ok) => setTimeout(() => ok(lists), 5) },
      tvwindow: {
        show: (ok, fail, area, type, layer) => { log.push('show ' + area.join(' ') + ' ' + layer); setTimeout(() => ok(area), 5); },
        setSource: (s, ok, fail) => { log.push('source ' + s.number); if (window.tvBroken) return fail({ name: 'Error', message: 'broken' }); current = Object.assign({ signal: true }, s); setTimeout(() => ok(current), 5); },
        getSource: () => current, getVideoResolution: () => ({ width: 1920, height: 1080, frequency: 60 }),
        hide: ok => { log.push('hide'); setTimeout(ok, 5); }
      }
    };
  }
}

// What a person would see.
function look() {
  const $ = id => document.getElementById(id), texts = s => [...document.querySelectorAll(s)].map(e => e.textContent), box = $('mock');
  const main = ['home', 'page', 'picker', 'finder', 'namer'].find(id => !$(id).hidden), on = document.querySelector('#cards .card.on .text span');
  return {
    video: box.hidden ? 'none' : box.textContent.replace('Simulated ', '') + ' ' + box.className, screen: main === 'page' ? $('title').textContent : main,
    cards: texts('#cards .card .text span'), focus: on && on.textContent, ports: texts('#ports .state'), port: texts('#ports .card.on .text span')[0], message: $('message').textContent, status: $('status').textContent,
    rows: Object.fromEntries([...document.querySelectorAll('.row')].map(r => [r.firstChild.textContent, r.lastChild.textContent])),
    list: $('list').hidden ? null : texts('#list li.on')[0], dimmed: $('dim').className === 'on', theme: document.body.dataset.theme,
    clock: $('clock').textContent, returns: window.TV.returns, exited: !!window.TV.exited
  };
}
function helpers(page) {
  const t = {
    page, run: page.run, look: () => page.run(look),
    press: async (...names) => {
      for (const name of names) {
        for (const type of ['rawKeyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, windowsVirtualKeyCode: KEYS[name], key: { ok: 'Enter', back: 'Escape' }[name] || 'Arrow' + name });
      }
    },
    // Waits until each named part of the screen has the expected value.
    see: async (expected, ms = 3000) => {
      const end = Date.now() + ms; let now;
      do {
        now = await t.look();
        if (Object.keys(expected).every(k => { try { assert.deepStrictEqual(now[k], expected[k]); return true; } catch (e) { return false; } })) return;
        await wait(50);
      } while (Date.now() < end);
      assert.deepStrictEqual(Object.fromEntries(Object.keys(expected).map(k => [k, now[k]])), expected);
    },
    // Checks that something is still true after a while.
    stays: async (expected, ms = 1200) => { await wait(ms); await t.see(expected, 0); },
    row: async (...labels) => {   // opens a settings page, then chooses a row in it
      await page.run((a, b) => { [].find.call(document.querySelectorAll('#menu li'), e => e.textContent === a).click(); if (b) [].find.call(document.querySelectorAll('.row'), e => e.firstChild.textContent === b).click(); }, ...labels);
    },
    ask: (port, age = 0) => page.run((p, a) => { TV.ask = { port: p, time: Date.now() - a }; }, port, age),
    hide: value => page.run(v => setHidden(v), value),
    // Long enough for a hide to count as the Home button. Small steps, because a big jump looks like standby.
    settle: async () => { for (let i = 0; i < 3; i++) { await page.run(() => skipTime(8000)); await wait(1100); } },
    saved: () => page.run(() => JSON.parse(localStorage.getItem('launcher'))),
    plug: (plugged, names) => page.run((p, n) => { TV.plugged = p; TV.names = n; setHidden(false); }, plugged, names)
  };
  return t;
}
const four = { state: FOUR };
const withState = extra => ({ state: Object.assign({}, FOUR, extra) });

// Opening devices
test('shows devices in the saved order, with the last one selected', withState({ last: 3 }), async t => {
  await t.see({ cards: ['Apple TV', 'Switch', 'Steam Deck', 'PS5'], focus: 'Steam Deck', video: 'none' });
});
test('opens the selected device, and Back returns', four, async t => {
  await t.press('down', 'ok'); await t.see({ video: 'HDMI 2 full' });
  assert.equal((await t.saved()).last, 2);
  await t.press('down', 'ok'); await t.stays({ video: 'HDMI 2 full' }, 500);
  await t.press('back'); await t.see({ video: 'none', screen: 'home', focus: 'Switch', message: '' });
});
test('selection stops at the first and last tile', four, async t => {
  await t.press('up'); await t.see({ focus: 'Apple TV' });
  await t.press('down', 'down', 'down', 'down', 'down'); await t.see({ focus: 'PS5' });
});
test('a device with no picture returns to the launcher with a message that closes itself', four, async t => {
  await t.run(() => { TV.awake = false; });
  await t.press('ok'); await t.see({ video: 'HDMI 4 full' });
  await t.see({ video: 'none', message: 'No picture from Apple TV. Is it turned on?' }, 12000);
  await t.see({ message: '' }, 6000);
});
test('a TV error shows a message', four, async t => {
  await t.run(() => { TV.fail = true; }); await t.press('ok');
  await t.see({ video: 'none', message: 'Could not open Apple TV: simulated failure' });
  await t.run(() => { TV.fail = false; }); await t.press('ok'); await t.see({ video: 'HDMI 4 full', message: '' });
});
test('pressing quickly ends on the last choice', four, async t => {
  await t.press('ok', 'back', 'down', 'ok', 'back', 'down', 'ok'); await t.stays({ video: 'HDMI 3 full' });
});
test('open last device at start, unless a button is pressed', withState({ autostart: true, last: 2 }), async t => {
  await t.see({ video: 'HDMI 2 full' }, 4000);
  await t.page.reload(); await t.press('down'); await t.stays({ video: 'none' }, 2200);
});
test('live preview follows the selection and stops in settings', withState({ preview: true }), async t => {
  await t.see({ video: 'HDMI 4 preview', status: 'Live' });
  await t.press('down'); await t.see({ video: 'HDMI 2 preview', status: 'Live' });
  await t.row('General'); await t.see({ video: 'none', status: '' });
});

// Phone shortcuts
test('a phone request opens a device from home, from settings and while watching', four, async t => {
  await t.ask(2); await t.see({ video: 'HDMI 2 full' });
  await t.ask(3); await t.see({ video: 'HDMI 3 full' });
  await t.press('back'); await t.see({ video: 'none' });
  await t.stays({ video: 'none' });
  await t.row('General', 'Dim when idle'); await t.see({ list: '5 minutes' });
  await t.ask(1); await t.see({ video: 'HDMI 1 full', list: null, screen: 'home' });
});
test('a phone request interrupts renaming', four, async t => {
  await t.row('General', 'Arrange and rename devices'); await t.press('right'); await t.see({ screen: 'namer' });
  await t.ask(2); await t.see({ video: 'HDMI 2 full', screen: 'home' });
});
test('old and impossible phone requests are ignored', four, async t => {
  await t.ask(2, 20000); await t.stays({ video: 'none' });
  await t.ask(9); await t.stays({ video: 'none' });
});
test('a phone request survives the page loading twice, and beats opening the last device', { state: Object.assign({}, FOUR, { autostart: true }) }, async t => {
  await t.ask(2); await t.see({ video: 'HDMI 2 full' });
  await t.page.reload(); await t.see({ video: 'HDMI 2 full' }); await t.stays({ video: 'HDMI 2 full' }, 2000);
});
test('a phone request is not repeated after a button press', four, async t => {
  await t.ask(2); await t.see({ video: 'HDMI 2 full' }); await t.press('back'); await t.see({ video: 'none' });
  await t.page.reload(); await t.stays({ video: 'none' });
});
test('a phone request arriving while hidden opens the device', four, async t => {
  await t.hide(true); await t.ask(3); await t.hide(false); await t.see({ video: 'HDMI 3 full' });
});

// Home button
test('Home returns to the launcher and closes the device', four, async t => {
  await t.press('ok'); await t.see({ video: 'HDMI 4 full' }); await t.settle();
  await t.hide(true); await t.see({ returns: 1 }); await t.hide(false); await t.see({ video: 'none', screen: 'home' });
});
test('a second quick Home press is left alone, even after a reload', four, async t => {
  await t.settle(); await t.hide(true); await t.see({ returns: 1 });
  await t.page.reload(); await t.hide(true); await t.stays({ returns: 0 }, 300);
});
test('a later Home press returns again', four, async t => {
  await t.settle(); await t.hide(true); await t.hide(false); await wait(3200); await t.hide(true); await t.see({ returns: 2 });
});
test('Home still works soon after the launcher returned and reloaded', four, async t => {
  await t.settle(); await t.hide(true); await t.see({ returns: 1 });
  await t.page.reload(); await wait(3200); await t.hide(true); await t.see({ returns: 1 });   // the count starts again after a reload
});
test('a device that takes the screen as the TV starts keeps it', withState({ autostart: true, preview: true }), async t => {
  await t.hide(true); await t.stays({ returns: 0, video: 'none' }, 2000);
  await t.hide(false); await t.see({ screen: 'home', video: 'HDMI 4 preview' });
});
test('a device that takes the screen after being opened keeps it', four, async t => {
  await t.settle(); await t.press('ok'); await t.see({ video: 'HDMI 4 full' });
  await t.hide(true); await t.stays({ returns: 0 }, 300);
  await t.hide(false); await t.see({ video: 'none', screen: 'home' });
});
test('a device that wakes the TV from standby keeps the screen', four, async t => {
  await t.settle(); await t.run(() => skipTime(3600000));   // frozen for an hour without being hidden
  await t.hide(true); await t.stays({ returns: 0 }, 300);
});
test('Home is left alone when the setting is off', withState({ home: false }), async t => {
  await t.hide(true); await t.stays({ returns: 0 }, 300);
});
test('after standby the same device opens again', withState({ home: false }), async t => {
  await t.press('ok'); await t.see({ video: 'HDMI 4 full' });
  await t.hide(true); await t.run(() => TV.hide()); await t.see({ video: 'none' }); await t.hide(false); await t.see({ video: 'HDMI 4 full' });
});
test('Exit leaves without coming back', four, async t => {
  await t.row('General', 'Exit to Samsung home'); await t.hide(true); await t.see({ exited: true, returns: 0 });
});

// Every port
const finder = t => t.row('Inputs', 'Port Activity Monitor');
test('every port is checked in turn and gets a status', four, async t => {
  await t.run(() => { TV.dark = [2, 4]; }); await finder(t);
  await t.see({ screen: 'finder', video: 'HDMI 1 preview', port: 'HDMI 1' });
  await t.see({ port: 'HDMI 4', ports: ['Last seen live', 'Last: no picture', 'Last seen live', 'Nothing detected'] }, 25000);
  await t.run(() => { TV.dark = []; }); await t.see({ ports: ['Last seen live', 'Last: no picture', 'Last seen live', 'Live now'] });
});
test('the activity monitor rechecks unselected ports after a quiet period', four, async t => {
  await finder(t);
  await t.see({ port: 'HDMI 4', ports: ['Last seen live', 'Last seen live', 'Last seen live', 'Live now'] }, 15000);
  assert.equal(await t.run(() => document.querySelector('#finder h1').textContent), 'Port Activity Monitor');
  assert.equal(await t.run(() => document.getElementById('keys')), null);
  await t.run(() => { TV.dark = [2]; skipTime(31000); });
  await t.see({ port: 'HDMI 4', ports: ['Last seen live', 'Last: no picture', 'Last seen live', 'Live now'] }, 20000);
  await t.press('up'); await t.see({ port: 'HDMI 3' });
  await t.stays({ port: 'HDMI 3' }, 2500);
  await t.press('ok'); await t.see({ video: 'HDMI 3 full' });
  await t.run(() => skipTime(31000)); await t.stays({ video: 'HDMI 3 full' }, 2500);
});
test('an unavailable signal is not reported as live', four, async t => {
  await t.run(() => { TV.picture = () => null; }); await finder(t);
  await t.see({ ports: ['Signal unavailable', 'Connected', 'Connected', 'Not checked yet'] }, 6000);
});
test('a port can be looked at, opened and set up from the list of ports', four, async t => {
  await finder(t); await t.press('down', 'down'); await t.see({ port: 'HDMI 3', video: 'HDMI 3 preview' });
  await t.stays({ port: 'HDMI 3' }, 3000);   // a button press ends the automatic round
  await t.press('ok'); await t.see({ video: 'HDMI 3 full' });
  await t.press('back'); await t.see({ video: 'HDMI 3 preview', screen: 'finder' });
  await t.press('right'); await t.see({ screen: 'picker', video: 'none' });
  await t.press('left', 'ok'); await t.see({ screen: 'finder', video: 'HDMI 3 preview' }); assert.equal((await t.saved()).slots[3], 'switch');
  await t.press('back'); await t.see({ screen: 'Inputs', video: 'none' }); await t.stays({ video: 'none' });
});
test('the list of ports moves to a device that wakes up', four, async t => {
  await finder(t); await t.press('down'); await t.see({ port: 'HDMI 2' });
  await t.run(() => { TV.plugged = [1, 2, 3, 4]; }); await t.see({ port: 'HDMI 4', video: 'HDMI 4 preview' }, 5000);
});
const EXTRA = [{ port: 'AV1', type: 'AV', number: 1, name: 'WWWWWWWWWWWWWWWW', connected: false }, { port: 'COMP1', type: 'COMP', number: 1, name: '', connected: false }, { port: 'TV1', type: 'TV', number: 1, name: '', connected: true }];
const extras = async t => { await t.run(e => { TV.extra = e; }, EXTRA); await finder(t); await wait(400); };
test('ports that are not HDMI are checked, and can be opened but not set up', withState({ last: 2 }), async t => {
  await t.run(e => { TV.extra = e; TV.dark = ['AV1']; }, EXTRA.slice(0, 1).concat(EXTRA[2])); await finder(t);
  await t.see({ port: 'TV', video: 'TV1 preview', ports: ['Last seen live', 'Last seen live', 'Last seen live', 'Last seen live', 'Last: no signal', 'Live now'] }, 28000);
  await t.press('right'); await t.stays({ screen: 'finder', port: 'TV' }, 300);
  await t.press('ok'); await t.see({ video: 'TV1 full' });
  await t.run(() => TV.hide()); await t.see({ video: 'none' }); await t.hide(false); await t.see({ video: 'TV1 full' });   // after standby
  await t.press('back'); await t.see({ screen: 'finder', port: 'TV' }); assert.equal((await t.saved()).last, 2);
  await t.press('back'); await t.see({ screen: 'Inputs' });
});
test('the list of ports scrolls when there are more than six', four, async t => {
  await extras(t); const shown = () => t.run(() => [...document.querySelectorAll('#ports .card')].filter(e => !e.hidden).map(e => e.querySelector('span').textContent));
  assert.deepEqual(await shown(), ['HDMI 1', 'HDMI 2', 'HDMI 3', 'HDMI 4', 'AV', 'Component']);
  await t.press(...Array(6).fill('down')); await t.see({ port: 'TV' });
  assert.deepEqual(await shown(), ['HDMI 2', 'HDMI 3', 'HDMI 4', 'AV', 'Component', 'TV']);
});
test('the list of ports survives a TV error', four, async t => {
  await t.run(() => { TV.fail = true; }); await finder(t);
  await t.see({ ports: Array(4).fill('Could not open') }, 12000);
});

// Settings
test('the sidebar and settings work with the remote', four, async t => {
  await t.press('left', 'down', 'down'); await t.see({ screen: 'Appearance' });
  await t.press('ok', 'ok'); await t.see({ theme: 'light' });
  await t.press('left', 'back'); await t.see({ screen: 'home' });
});
test('settings are saved', four, async t => {
  await t.row('Appearance', 'Theme'); await t.row('Appearance', 'Theme'); await t.row('Appearance', 'Clock');
  await t.row('General', 'Open last device at start'); await t.row('General', 'Home button opens launcher');
  await t.page.reload(); await t.see({ theme: 'black' });
  assert.match((await t.look()).clock, /^\d\d:\d\d$/);
  await t.press('left'); await t.row('General');
  const rows = (await t.look()).rows; assert.equal(rows['Open last device at start'], 'On'); assert.equal(rows['Home button opens launcher'], 'Off');
});
test('the glass look can be turned on, is saved, and still shows live video', withState({ preview: true }), async t => {
  const images = () => t.run(() => ['glow', 'plug'].map(id => [].filter.call(document.querySelectorAll('#' + id + ' img.on'), e => e.naturalWidth).map(e => e.getAttribute('src'))));
  assert.deepEqual(await images(), [['art/appletv-glow.png'], []]);
  await t.row('Appearance', 'Glass look'); await t.page.reload(); await wait(300);
  assert.deepEqual(await images(), [['art/appletv-glass.webp'], ['art/appletv-fill.webp']]);
  await t.see({ status: 'Live' }); await wait(200); assert.equal(await t.run(() => getComputedStyle(document.getElementById('plug')).opacity), '0');
  await t.row('Appearance', 'Glass look'); await wait(200); assert.deepEqual(await images(), [['art/appletv-glow.png'], []]);
});
test('glass tray preserves device art, a thin video rim and immediate remote focus', withState({ glass: true }), async t => {
  await t.see({ focus: 'Apple TV' }); await wait(250);
  const style = () => t.run(() => {
    const tray = document.getElementById('cards'), card = tray.querySelector('.card.on');
    const plate = getComputedStyle(card, '::before'), rim = getComputedStyle(document.getElementById('home'), '::before');
    return {
      tray: getComputedStyle(tray).backgroundImage,
      cardBg: getComputedStyle(card).backgroundColor, art: getComputedStyle(card.querySelector('.art')).width,
      image: card.querySelector('img').getAttribute('src'), height: getComputedStyle(card).height,
      plate: plate.backgroundImage, opacity: plate.opacity, border: plate.borderTopWidth,
      blur: getComputedStyle(tray).backdropFilter, motion: plate.transitionDuration,
      rim: [rim.left, rim.top, rim.width, rim.height, rim.borderTopWidth]
    };
  });
  const first = await style();
  assert.match(first.tray, /^linear-gradient/);
  assert.match(first.plate, /^linear-gradient/);
  assert.deepEqual([first.cardBg, first.art, first.image, first.height, first.opacity, first.border, first.blur], ['rgba(0, 0, 0, 0)', '144px', 'art/appletv.png', '162px', '1', '1px', 'none']);
  assert.deepEqual(first.rim, ['172px', '196px', '1160px', '656px', '4px']);
  await t.press('down', 'down'); await t.see({ focus: 'Steam Deck' }); await wait(250);
  assert.equal((await style()).image, 'art/steamdeck.png'); assert.equal((await style()).opacity, '1');
  assert.equal(await t.run(() => document.querySelectorAll('#cards .card.on').length), 1);
  await t.page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await t.press('up'); await t.see({ focus: 'Switch' }); assert.equal((await style()).motion, '0s');
  await t.row('Appearance', 'Glass look'); await t.page.reload(); await wait(250);
  assert.equal(await t.run(() => getComputedStyle(document.getElementById('cards')).backgroundImage), 'none');
});
test('three-device glass tray fits safely and keeps the original large device icons', withState({ glass: true, slots: Object.assign({}, FOUR.slots, { 1: 'hidden' }) }), async t => {
  await t.see({cards: ['Apple TV', 'Switch', 'Steam Deck']});
  const sizes = await t.run(() => {
    const tray = document.getElementById('cards'), card = tray.querySelector('.card');
    return [getComputedStyle(card).height, getComputedStyle(card.querySelector('.art')).width, tray.getBoundingClientRect().height];
  });
  assert.deepEqual(sizes, ['216px', '200px', 672]);
});
test('empty preview has a solid theme-aware background that disappears for live video', withState({ glass: true }), async t => {
  await t.run(() => { TV.dark = [1]; }); await finder(t);
  await t.see({ port: 'HDMI 1', video: 'HDMI 1 preview' });
  await t.press('up'); // keep the selected port while its signal changes
  const backgrounds = await t.run(() => {
    const el = document.getElementById('look'), body = document.body, old = body.dataset.theme;
    const colors = ['dark', 'light', 'black'].map(theme => { body.dataset.theme = theme; return getComputedStyle(el).backgroundColor; });
    body.dataset.theme = old;
    const r = el.getBoundingClientRect();
    return { colors, bounds: [r.x, r.y, r.width, r.height] };
  });
  assert.deepEqual(backgrounds, { colors: ['rgb(23, 28, 36)', 'rgb(244, 245, 247)', 'rgb(17, 18, 21)'], bounds: [176, 200, 1152, 648] });
  await t.run(() => { TV.dark = []; });
  await t.see({ ports: ['Live now', 'Connected', 'Connected', 'Not checked yet'] });
  assert.equal(await t.run(() => getComputedStyle(document.getElementById('look')).display), 'none');
});
test('glass port tray fits six visible ports and keeps scrolling focus', withState({ glass: true }), async t => {
  await extras(t); await t.press(...Array(6).fill('down')); await t.see({ port: 'TV' });
  const sizes = await t.run(() => {
    const tray = document.getElementById('ports'), card = tray.querySelector('.card.on');
    return { visible: [...tray.children].filter(e => !e.hidden).length, bottom: tray.getBoundingClientRect().bottom, card: getComputedStyle(card).height, ring: getComputedStyle(document.getElementById('finder'), '::before').borderTopWidth };
  });
  assert.equal(sizes.visible, 6); assert.equal(sizes.card, '132px'); assert.equal(sizes.ring, '4px'); assert.ok(sizes.bottom <= 1080);
});
test('the dim list can be cancelled or chosen', four, async t => {
  await t.row('General', 'Dim when idle'); await t.see({ list: '5 minutes' });
  await t.press('down', 'back'); await t.see({ list: null }); assert.equal((await t.look()).rows['Dim when idle'], '5 minutes');
  await t.row('General', 'Dim when idle'); await t.press('up', 'up', 'up', 'up', 'up', 'ok'); assert.equal((await t.look()).rows['Dim when idle'], '1 minute');
  await t.row('General', 'Dim when idle'); await t.press(...Array(12).fill('down'), 'ok'); assert.equal((await t.look()).rows['Dim when idle'], 'Never');
  assert.equal((await t.saved()).dim, 0);
});
test('dims when idle, and the first press only wakes it', { state: Object.assign({}, FOUR, { dim: 2 }), fastMinutes: true }, async t => {
  await t.see({ dimmed: true }); await t.press('down'); await t.see({ dimmed: false, focus: 'Apple TV' });
});
test('does not dim when set to Never or while watching', { state: Object.assign({}, FOUR, { dim: 4 }), fastMinutes: true }, async t => {
  await t.press('ok'); await t.stays({ dimmed: false, video: 'HDMI 4 full' }, 1700);
  await t.press('back'); await t.see({ dimmed: true });
  await t.run(() => { const s = JSON.parse(localStorage.launcher); s.dim = 0; localStorage.launcher = JSON.stringify(s); });
  await t.page.reload(); await t.stays({ dimmed: false }, 1700);
});

// Devices
test('a new device can be set up from its tile', { state: { v: 7, slots: { 1: 'appletv' }, last: 1 } }, async t => {
  await t.see({ cards: ['Apple TV', 'New device', 'New device'] });
  await t.press('down', 'ok'); await t.see({ screen: 'picker' });
  await t.press('right', 'right', 'right', 'ok'); await t.see({ cards: ['Apple TV', 'PS5', 'New device'], focus: 'PS5' });
  await t.page.reload(); await t.see({ cards: ['Apple TV', 'PS5', 'New device'] });
});
test('Nothing hides a port that is in use', four, async t => {
  await t.row('Inputs', 'HDMI 2'); await t.press('down', 'right', 'right', 'right', 'ok');
  await t.press('left', 'back'); await t.see({ cards: ['Apple TV', 'Steam Deck', 'PS5'] });
  assert.equal((await t.saved()).slots[2], 'hidden');
});
test('Other asks for a name, and an empty name restores the standard one', four, async t => {
  await t.row('Inputs', 'HDMI 2'); await t.press('down', 'right', 'right', 'ok'); await t.see({ screen: 'namer' });
  await t.page.send('Input.insertText', { text: '<b>Projector' }); await t.press('ok');
  await t.see({ cards: ['Apple TV', '<b>Projector', 'Steam Deck', 'PS5'] });
  await t.run(() => { TV.names = {}; }); await t.row('General', 'Arrange and rename devices'); await t.press('right'); await t.see({ screen: 'namer' });
  await t.run(() => { document.getElementById('name').value = ''; }); await t.press('ok'); await t.see({ cards: ['Apple TV', 'Other', 'Steam Deck', 'PS5'] });
});
test('devices can be rearranged, and the order is saved', four, async t => {
  await t.row('General', 'Arrange and rename devices'); await t.see({ screen: 'home' });
  await t.press('ok', 'down', 'down', 'ok', 'back'); await t.see({ cards: ['Switch', 'Steam Deck', 'Apple TV', 'PS5'], focus: 'Apple TV' });
  await t.page.reload(); await t.see({ cards: ['Switch', 'Steam Deck', 'Apple TV', 'PS5'] });
});
test('a device that moves ports keeps its name and place', { state: { v: 7, slots: { 1: 'appletv', 2: 'switch', 3: 'empty', 4: 'empty' }, names: { 1: 'Den' }, last: 1 } }, async t => {
  await t.plug([2, 3], { 3: 'Apple TV' }); await wait(500); await t.see({ cards: ['Den', 'Switch'] });
  const s = await t.saved(); assert.equal(s.slots[3], 'appletv'); assert.equal(s.slots[1], 'empty'); assert.equal(s.names[3], 'Den');
});
test('a port chosen by hand is not changed by the name the TV gives it', four, async t => {
  await t.plug([1, 2, 3], { 1: 'Apple TV', 2: 'Xbox' }); await t.stays({ cards: ['Apple TV', 'Switch', 'Steam Deck', 'PS5'] }, 500);
});
test('with nothing plugged in it says so and nothing breaks', { state: { v: 7, slots: { 1: 'hidden', 2: 'hidden', 3: 'hidden', 4: 'hidden' } } }, async t => {
  await t.see({ cards: [] }); await t.press('down', 'ok'); await t.stays({ video: 'none', screen: 'home' }, 400);
  assert.equal(await t.run(() => document.getElementById('nothing').hidden), false);
});

// Saved settings from older versions
test('starts with no saved settings', {}, async t => { await t.see({ cards: ['Apple TV', 'New device', 'New device'], theme: 'dark' }); });
test('starts with damaged saved settings', { raw: '{not json' }, async t => { await t.see({ cards: ['Apple TV', 'New device', 'New device'] }); });
test('reads settings from the first version', { state: { ports: { switch: 2, ps5: 3 }, last: 'ps5' } }, async t => {
  await t.see({ cards: ['Apple TV', 'Switch', 'PS5'], focus: 'PS5' });
});
test('forgets the guessed ports from before 0.9', { state: { v: 6, slots: { 1: 'appletv', 2: 'switch', 3: 'ps5' }, last: 3 } }, async t => {
  await t.see({ cards: ['Apple TV', 'New device', 'PS5'], focus: 'PS5' }); assert.equal((await t.saved()).v, 7);
});

// Layout: anything past the edge makes the TV zoom out and show a white border.
const overflow = () => {
  const out = [document.documentElement.scrollWidth > 1920 || document.documentElement.scrollHeight > 1080 ? 'page is ' + document.documentElement.scrollWidth + 'x' + document.documentElement.scrollHeight : ''];
  document.querySelectorAll('body *').forEach(e => {
    const r = e.getBoundingClientRect();
    if (!e.closest('#ambient') && r.width && r.height && (r.right > 1920 || r.bottom > 1080)) out.push((e.id || e.className || e.tagName) + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round));
  });
  return out.filter(Boolean);
};
for (const [name, steps] of [['home', []], ['sidebar', [t => t.press('left')]], ['inputs', [t => t.row('Inputs')]], ['appearance', [t => t.row('Appearance')]],
  ['general with sidebar', [t => t.row('General'), t => t.press('left')]], ['choice list', [t => t.row('General', 'Dim when idle')]], ['picker', [t => t.row('Inputs', 'HDMI 2')]],
  ['arranging', [t => t.row('General', 'Arrange and rename devices'), t => t.press('ok')]], ['naming', [t => t.row('General', 'Arrange and rename devices'), t => t.press('right')]],
  ['glass home', [t => t.row('Appearance', 'Glass look'), t => t.press('left', 'back')]], ['glass settings', [t => t.row('Appearance', 'Glass look')]],
  ['every port', [finder]], ['every port, with others', [extras]],
  ['diagnostics', [t => t.row('General', 'Diagnostics')]]]) {
  test('nothing sticks out: ' + name, withState({ names: { 4: 'WWWWWWWWWWWWWWWW' } }), async t => {
    for (const step of steps) await step(t);
    await t.run(() => { document.body.style.setProperty('--dx', '6px'); document.body.style.setProperty('--dy', '8px'); });   // the furthest burn-in protection moves things
    await wait(400); assert.deepEqual(await t.run(overflow), []);
  });
}
test('burn-in protection moves things, but only a little', { state: Object.assign({}, FOUR, { dim: 0 }), fastMinutes: true }, async t => {
  const seen = await t.run(async () => {
    const out = new Set(); for (let i = 0; i < 90; i++) { out.add(document.body.style.getPropertyValue('--dx') + document.body.style.getPropertyValue('--dy')); await new Promise(r => setTimeout(r, 60)); } return [...out].filter(Boolean);
  });
  assert.ok(seen.length > 8, 'positions: ' + seen.length);
  for (const s of seen) { const [x, y] = s.match(/-?\d+/g).map(Number); assert.ok(Math.abs(x) <= 6 && y >= -6 && y <= 8, s); }
});

// The part of tv.js that runs on the TV, with a stand-in for the TV
const onTv = { state: FOUR, tv: true };
test('on the TV: shows the video window before choosing the input', onTv, async t => {
  await t.press('ok'); await wait(300);
  assert.deepEqual(await t.run(() => tvLog), ['show 0px 0px 1920px 1080px FRONT', 'source 4']);
  await t.press('back'); await wait(200); assert.equal(await t.run(() => tvLog.pop()), 'hide');
});
test('on the TV: a sleeping device can still be opened', onTv, async t => {
  await t.press('down', 'down', 'ok'); await wait(300); assert.equal(await t.run(() => tvLog.pop()), 'source 3');
});
test('on the TV: finds and opens the antenna', onTv, async t => {
  await finder(t); await wait(300); await t.press('down', 'down', 'down', 'down'); await t.see({ port: 'TV', ports: ['Connected', 'Connected', 'Connected', 'Connected', 'Live now'].map((s, i) => [0, 2].includes(i) ? 'Not checked yet' : s) });
  await t.press('ok'); await wait(300); assert.equal(await t.run(() => tizen.tvwindow.getSource().type), 'TV');
});
test('on the TV: a failure to switch shows a message', onTv, async t => {
  await t.run(() => { window.tvBroken = true; }); await t.press('ok'); await t.see({ message: 'Could not open Apple TV: broken' });
});
test('on the TV: reads the port a helper asks for', onTv, async t => {
  await t.run(() => { tvData = [{ key: 'other', value: ['x'] }, { key: 'hdmi', value: ['2', String(Date.now())] }]; }); await wait(900);
  assert.equal(await t.run(() => tvLog.pop()), 'source 2');
});
test('on the TV: Home reopens this app', onTv, async t => {
  await t.settle(); await t.hide(true); assert.deepEqual(await t.run(() => tvLog), ['launch MinLaunch1.Launcher']);
});

// Files, without a browser
test('files: every device type has artwork and colours', null, () => {
  const types = [...read('main.js').split('var TYPES')[1].split('];')[0].matchAll(/\['(\w+)', '/g)].map(m => m[1]);
  assert.ok(types.length >= 10);
  for (const id of types.concat('new')) {
    for (const end of ['.png', '-big.png', '-glow.png', '-glass.webp', '-fill.webp']) assert.ok(fs.existsSync(path.join(root, 'art', id + end)), id + end);
    assert.match(read('style.css'), new RegExp('\\.' + id + '\\b[^{\\n]*\\{ --a:'), id + ' colours');
  }
});
test('files: the version is the same in config.xml and Diagnostics', null, () => {
  assert.equal(/widget[^>]* version="([\d.]+)"/.exec(read('config.xml'))[1], /'Launcher ([\d.]+) /.exec(read('main.js'))[1]);
});
test('files: each helper sends its own port to the launcher, then closes', null, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'helpers-'));
  try {
    execFileSync(process.execPath, [path.join(__dirname, 'helpers.js'), dir]);
    const launcher = /application id="([^"]+)"/.exec(read('config.xml'))[1];
    for (const port of [1, 2, 3, 4]) {
      const config = fs.readFileSync(path.join(dir, 'hdmi' + port, 'config.xml'), 'utf8'), id = /application id="([^"]+)" package="([^"]+)"/.exec(config);
      assert.ok(!config.includes('@')); assert.equal(id[1], 'MinHdmi00' + port + '.HDMI' + port); assert.equal(id[2].length, 10);
      assert.ok(fs.existsSync(path.join(dir, 'hdmi' + port, 'icon.png')));
      const sent = [], tizen = {
        ApplicationControl: function (a, b, c, d, data) { this.data = data; }, ApplicationControlData: function (key, value) { this.key = key; this.value = value; },
        application: { getCurrentApplication: () => ({ appInfo: { id: id[1] }, exit: () => sent.push('exit') }), launchAppControl: (ask, to, ok) => { sent.push(to, ask.data[0].key, ask.data[0].value[0], Math.abs(ask.data[0].value[1] - Date.now()) < 5000); ok(); } }
      };
      vm.runInNewContext(/<script>([\s\S]*)<\/script>/.exec(fs.readFileSync(path.join(dir, 'hdmi' + port, 'index.html'), 'utf8'))[1], { tizen, Date, String });
      assert.deepEqual(sent, [launcher, 'hdmi', String(port), true, 'exit']);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

(async () => {
  const words = process.argv.slice(2).join(' ').toLowerCase(), queue = tests.filter(t => t.name.toLowerCase().includes(words)), total = queue.length, failed = [];
  if (!total) throw Error('No test matches "' + words + '"');
  const browser = queue.some(t => t.options) ? await start() : null, began = Date.now();
  async function worker() {
    for (let next; (next = queue.shift());) {
      let page;
      try {
        if (next.options) page = await browser.open(`(${prepare})(${JSON.stringify(next.options)})`);
        if (page) await wait(300);   // until the launcher knows which ports are in use
        await next.fn(page && helpers(page));
        if (page) { assert.deepEqual(page.errors, [], 'errors in the page'); assert.deepEqual(page.requests.filter(u => !u.startsWith(browser.url)), [], 'requests to other sites'); }
        console.log('  ok    ' + next.name);
      } catch (e) { failed.push(next.name); console.log('  FAIL  ' + next.name + '\n        ' + String(e.message || e).replace(/\n/g, '\n        ')); }
      if (page) await page.close();
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  if (browser) await browser.stop();
  console.log(`\n${total - failed.length} of ${total} passed in ${Math.round((Date.now() - began) / 1000)}s`);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
