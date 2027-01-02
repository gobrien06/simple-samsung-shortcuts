(function () {
  'use strict';
  // What can be plugged in. Each id has matching artwork in index.html and colours in style.css.
  var TYPES = [
    ['appletv', 'Apple TV'], ['switch', 'Switch'], ['steamdeck', 'Steam Deck'], ['ps5', 'PS5'], ['xbox', 'Xbox'],
    ['pc', 'PC'], ['bluray', 'Blu-ray'], ['soundbar', 'Soundbar'], ['other', 'Other'], ['none', 'Nothing']
  ];
  var PORTS = [1, 2, 3, 4], PICKER_COLUMNS = 5;
  var STAGE = [176, 200, 1152, 648];   // where #stage sits on screen
  var PREVIEW_DELAY = 700, AUTOSTART_DELAY = 1500, TV_TIMEOUT = 8000, PORT_CHECK = 10000, NOTICE_TIME = 4000, FIND_WAIT = 10, PORTS_SHOWN = 6, FIND_PAUSE = 1500, FIND_REFRESH = 30000, SIGNAL_WAIT = 8, ASK_AGE = 10000, ASK_CHECK = 500;
  var $ = function (id) { return document.getElementById(id); };
  function typeName(id) { return (TYPES.find(function (t) { return t[0] === id; }) || ['', ''])[1]; }

  // Names the TV gives devices, matched to types.
  var NAMES = [[/apple/i, 'appletv'], [/switch|nintendo/i, 'switch'], [/steam/i, 'steamdeck'], [/playstation|ps[345]/i, 'ps5'], [/xbox/i, 'xbox'],
    [/blu-?ray/i, 'bluray'], [/sound ?bar|receiver/i, 'soundbar'], [/\bpc\b|computer/i, 'pc']];

  // set: ports the user chose by hand, which the TV's names never override.
  // slots: port -> type id, 'empty' (shows a tile if something appears) or 'hidden' (never shows one).
  var state = { slots: null, last: null, autostart: false, theme: 'dark', preview: false, way: 'A', set: {}, order: [], names: {}, home: true, clock24: false, dim: 5, glass: false };
  try { Object.assign(state, JSON.parse(localStorage.getItem('launcher')) || {}); } catch (e) { /* use defaults */ }
  // Live preview was on by default before 0.6 and is slow on the TV, so turn it off once.
  if (!state.v) { state.v = 6; state.preview = false; }
  // Before 0.9 the ports were guesses. Forget those: the TV says what is really connected.
  if (state.v < 7) {
    state.v = 7; state.way = 'A';
    var guess = { 1: 'appletv', 2: 'switch', 3: 'steamdeck' };
    PORTS.forEach(function (n) { if (state.slots && state.slots[n] === guess[n]) state.slots[n] = 'empty'; });
  }
  if (!state.slots) {   // first run, or settings saved by a version that stored device -> port
    var old = Object.assign({}, state.ports);
    state.slots = {};
    Object.keys(old).forEach(function (id) { if (!state.slots[old[id]]) state.slots[old[id]] = id; });
    if (typeof state.last === 'string') state.last = old[state.last] || null;
    delete state.ports;
  }
  PORTS.forEach(function (n) {
    var s = state.slots[n];
    if (s !== 'hidden' && (s === 'none' || !typeName(s))) state.slots[n] = 'empty';
  });
  function save() {
    try { localStorage.setItem('launcher', JSON.stringify(state)); } catch (e) { /* works without saving */ }
  }

  var seen = '';
  var tvNames = {};     // port -> what the TV calls it
  var connected = [];   // ports the TV says have something plugged in
  function isNew(n) { return state.slots[n] === 'empty' && connected.indexOf(n) >= 0; }
  // Name ports from the TV's own list, and free a type's old port when the device has moved.
  function learn(list) {
    list.forEach(function (p) {
      tvNames[p.port] = p.name;
      var hit = NAMES.find(function (n) { return n[0].test(p.name); });
      if (!hit || state.set[p.port] || state.slots[p.port] === 'hidden' || state.slots[p.port] === hit[1]) return;
      PORTS.forEach(function (n) {
        if (state.slots[n] === hit[1] && !state.set[n] && !list.some(function (q) { return q.port === n && hit[0].test(q.name); })) {
          // Same device, new port: it keeps its place and its name.
          state.slots[n] = 'empty';
          if (state.names[n]) { state.names[p.port] = state.names[n]; delete state.names[n]; }
          var order = ordered(), a = order.indexOf(n), b = order.indexOf(p.port);
          order[a] = p.port; order[b] = n; state.order = order;
        }
      });
      state.slots[p.port] = hit[1]; save();
    });
  }
  function ordered() {   // every port, in the order the user arranged them
    return state.order.concat(PORTS.filter(function (n) { return state.order.indexOf(n) < 0; }));
  }
  function devices() {
    return ordered().filter(function (n) { return typeName(state.slots[n]) || isNew(n); }).map(function (n) {
      return isNew(n) ? { port: n, id: 'new', name: 'New device' } : { port: n, id: state.slots[n], name: state.names[n] || typeName(state.slots[n]) };
    });
  }
  function current() {
    var list = devices();
    return list.find(function (d) { return d.port === focus; }) || list[0] || null;
  }

  // A setting row: label, choices as [value, text], and the key it is stored under.
  function setting(label, key, choices) {
    return {
      label: label, toggle: choices === ONOFF,
      text: function () { return (choices.find(function (c) { return c[0] === state[key]; }) || choices[0])[1]; },
      act: function () {
        if (choices.length > 3) return openList(key, choices);
        var i = choices.findIndex(function (c) { return c[0] === state[key]; });
        state[key] = choices[(i + 1) % choices.length][0]; save();
      }
    };
  }
  var ONOFF = [[true, 'On'], [false, 'Off']];
  var PAGES = [
    { name: 'Home', icon: 'home' },
    { name: 'Inputs', icon: 'inputs', rows: [{ label: 'Port Activity Monitor', text: function () { return ''; }, act: find }].concat(PORTS.map(function (n) {
      return {
        label: 'HDMI ' + n,
        text: function () { return isNew(n) ? 'New device' : state.names[n] || typeName(state.slots[n]) || (state.slots[n] === 'hidden' ? 'Hidden' : 'Empty'); },
        act: function () { pick(n); }
      };
    }), setting('Live preview', 'preview', ONOFF),
      setting('How inputs open', 'way', [['A', 'A: in front'], ['B', 'B: behind']])) },
    { name: 'Appearance', icon: 'look', rows: [
      setting('Theme', 'theme', [['dark', 'Dark'], ['light', 'Light'], ['black', 'Pure black']]),
      setting('Glass look', 'glass', ONOFF),
      setting('Clock', 'clock24', [[false, '12-hour'], [true, '24-hour']])] },
    { name: 'General', icon: 'general', rows: [
      setting('Open last device at start', 'autostart', ONOFF),
      setting('Home button opens launcher', 'home', ONOFF),
      setting('Dim when idle', 'dim', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (n) {
        return [n, n + (n === 1 ? ' minute' : ' minutes')];
      }).concat([[0, 'Never']])),
      { label: 'Arrange and rename devices', text: function () { return ''; }, act: arrange },
      { label: 'Diagnostics', text: function () { return ''; }, act: showLog },
      { label: 'Exit to Samsung home', text: function () { return ''; }, act: function () { leaving = true; TV.exit(); } }] }
  ];

  var page = 0, inSide = false, focus = state.last, row = 0, watching = false;
  var picking = 0, choice = 0;   // picking: the port being set up, or 0
  var arranging = false, held = false, naming = 0, menu = null;   // menu: the open choice list {key, choices, at}
  // The port finder. looking: the port on screen. unseen: ports still to check. found: port -> 'live', 'none', 'unknown' or 'error'.
  var finding = false, looking = 0, unseen = [], found = {}, findTimer = null, nextSweep = 0, others = [];   // others: inputs that are not HDMI
  var noticeTimer = null, autostart = null, previewTimer = null, idleTimer = null, dimmed = false, drawn = '';

  // The TV handles one change at a time: keep only the newest request and work towards it.
  var wanted = null, busy = false, openedAt = 0;   // openedAt: when a device was last opened full screen
  function limit(promise) {
    return Promise.race([promise, new Promise(function (ok, fail) {
      setTimeout(function () { fail(new Error('the TV did not respond')); }, TV_TIMEOUT);
    })]);
  }
  function tv(port, full, name, find) {
    wanted = { port: port, full: full, name: name, find: find };
    if (full) openedAt = Date.now();
    document.body.classList.toggle('under', !!full && state.way === 'B');   // clears the page so video behind it shows
    if (!busy) work();
  }
  function work() {
    var job = wanted; busy = true;
    limit(job.port ? TV.show(job.port, job.full ? null : STAGE, state.way) : TV.hide()).then(function () {
      if (job !== wanted) return;
      if (job.full) { if (typeof job.port === 'number') { state.last = job.port; save(); } say(''); awaitPicture(job, SIGNAL_WAIT); }
      else if (job.find) watchPort(job, 0);
      else if (job.port) showLive(job, 8);
    }, function (e) {
      if (job !== wanted) return;
      if (job.full) { watching = false; document.body.classList.remove('under'); notice('Could not open ' + job.name + ': ' + (e.message || e.name)); }
      else if (job.find) result(job.port, 'error');
      else if (job.port) $('status').textContent = 'Preview unavailable';
    }).then(function () { busy = false; if (job !== wanted) work(); });
  }
  // Reveal the preview once the TV has a picture; it reports none for a moment after switching.
  function showLive(job, tries) {
    if (job !== wanted) return;
    if (TV.signal()) { $('status').textContent = 'Live'; document.body.classList.add('live'); return; }
    if (tries > 1) return setTimeout(function () { showLive(job, tries - 1); }, 400);
    $('status').textContent = 'No signal';
  }
  // A device that is off gives a black screen, so come back and say so.
  function awaitPicture(job, tries) {
    setTimeout(function () {
      if (job !== wanted || !watching || TV.signal()) return;
      if (tries > 1) return awaitPicture(job, tries - 1);
      watching = false; tv(0); notice('No picture from ' + job.name + '. Is it turned on?'); startPreview(); checkPorts();
    }, 1000);
  }
  function clearPreview() {
    clearTimeout(previewTimer); clearTimeout(findTimer); findTimer = null; $('status').textContent = ''; document.body.classList.remove('live');
  }
  function stopPreview() {
    clearPreview();
    if (wanted && wanted.port) tv(0);
  }
  function startPreview() {
    if (finding) { if (!picking && !naming && !dimmed && !watching) check(looking); return; }
    stopPreview();
    var d = current();
    if (!d || page !== 0 || picking || arranging || naming || dimmed || !state.preview || watching || autostart) return;
    previewTimer = setTimeout(function () { tv(d.port, false); }, PREVIEW_DELAY);
  }

  // Samsung supplies live signal only for the displayed input. Keep the last verified result
  // for every source, and repeat the sweep after a quiet period. The remote takes priority.
  function find() { finding = true; found = {}; others = []; unseen = PORTS.slice(1); check(PORTS[0]); checkPorts(); checkOthers(); }
  function pauseSweep() { unseen = []; clearTimeout(findTimer); findTimer = null; nextSweep = Date.now() + FIND_REFRESH; }
  function monitor() {
    if (!finding || watching || picking || naming || dimmed || document.hidden) return;
    checkPorts(); checkOthers();
    if (busy || unseen.length || findTimer || !found[looking] || Date.now() < nextSweep) return;
    var all = spots(), at = all.indexOf(looking);
    // Check the other inputs in order, returning to the originally displayed source.
    unseen = all.slice(at + 1).concat(all.slice(0, at + 1));
    if (unseen.length) check(unseen.shift());
  }
  var KINDS = { TV: ['TV', 'Antenna or cable'], AV: ['AV', 'Composite video'], COMP: ['Component', ''], SVIDEO: ['S-Video', ''], PC: ['PC', 'VGA'], SCART: ['SCART', ''], DVI: ['DVI', ''] };
  function other(port) { return others.find(function (o) { return o.port === port; }); }
  function spots() { return PORTS.concat(others.map(function (o) { return o.port; })); }
  function portName(port) {
    var o = other(port);
    return !o ? 'HDMI ' + port : (KINDS[o.type] || [o.type])[0] + (o.number > 1 ? ' ' + o.number : '');
  }
  function checkOthers() {
    TV.others().then(function (now) {
      if (!finding || watching || picking || naming || dimmed || document.hidden || JSON.stringify(now) === JSON.stringify(others)) return;
      now.forEach(function (o) {
        var old = other(o.port);
        if (!old && unseen.length && unseen.indexOf(o.port) < 0 && looking !== o.port) unseen.push(o.port);
        if (old && old.connected !== o.connected && o.port !== looking) delete found[o.port];
      });
      others.forEach(function (o) { if (!now.some(function (n) { return n.port === o.port; })) delete found[o.port]; });
      others = now;
      unseen = unseen.filter(function (n) { return spots().indexOf(n) >= 0; });
      if (spots().indexOf(looking) < 0) return check(PORTS[0]);
      render();
    }, function () { /* the HDMI ports still work without it */ });
  }
  function check(port) { nextSweep = Date.now() + FIND_REFRESH; looking = port; delete found[port]; clearPreview(); tv(port, false, '', true); render(); }
  function watchPort(job, misses) {
    setTimeout(function () {
      if (job !== wanted || !finding || watching || picking || naming || dimmed || document.hidden) return;
      var signal = TV.picture();
      misses = signal === true ? 0 : misses + 1;
      if (!misses) result(job.port, 'live'); else if (misses >= FIND_WAIT) result(job.port, signal === false ? 'none' : 'unknown');
      watchPort(job, misses);
    }, 500);
  }
  function result(port, what) {
    if (found[port] === what) return;
    found[port] = what; document.body.classList.toggle('live', what === 'live'); render();
    clearTimeout(findTimer); findTimer = null;
    if (unseen.length) findTimer = setTimeout(function () {
      findTimer = null;
      if (!finding || watching || picking || naming || dimmed || document.hidden) { pauseSweep(); return; }
      if (unseen.length) check(unseen.shift());
    }, FIND_PAUSE);
    else nextSweep = Date.now() + FIND_REFRESH;
  }
  function portState(n) {   // [css class, text]
    var here = n === looking, plugged = other(n) ? other(n).connected : connected.indexOf(n) >= 0;
    if (found[n] === 'live') return ['live', here ? 'Live now' : 'Last seen live'];
    if (found[n] === 'error') return ['none', 'Could not open'];
    if (found[n] === 'unknown') return ['', 'Signal unavailable'];
    if (here && !found[n]) return ['', 'Checking\u2026'];
    if (plugged) return ['none', found[n] ? (here ? 'Connected, no picture' : 'Last: no picture') : 'Connected'];
    return ['', found[n] ? (here ? 'Nothing detected' : 'Last: no signal') : 'Not checked yet'];
  }
  function drawPorts() {
    var all = spots(), first = Math.max(0, all.indexOf(looking) - PORTS_SHOWN + 1);
    if ($('ports').dataset.key !== String(all)) makePorts(all);
    $('ports').className = all.length > 4 ? 'many' : '';
    all.forEach(function (n, i) {
      var o = other(n), called = o ? o.name : tvNames[n];
      var el = $('ports').children[i], id = o ? 'other' : typeName(state.slots[n]) ? state.slots[n] : isNew(n) ? 'new' : 'none', s = portState(n), lines = el.querySelectorAll('small');
      var img = el.querySelector('img'), src = 'art/' + id + '.png';
      if (img.getAttribute('src') !== src) img.src = src;
      el.hidden = i < first || i >= first + PORTS_SHOWN;
      el.classList.toggle('on', n === looking);
      lines[0].textContent = o ? (KINDS[o.type] || ['', ''])[1] : typeName(state.slots[n]) ? 'Set as ' + (state.names[n] || typeName(state.slots[n])) : state.slots[n] === 'hidden' ? 'Hidden' : 'Not set up';
      lines[1].textContent = called ? 'TV says ' + called : '';
      lines[2].textContent = s[1]; lines[2].className = 'state ' + s[0];
    });
    $('look').children[0].textContent = !found[looking] ? 'Checking ' + portName(looking) + '\u2026' : found[looking] === 'error' ? 'The TV could not open ' + portName(looking) : found[looking] === 'unknown' ? 'Signal unavailable for ' + portName(looking) : 'No picture on ' + portName(looking);
    $('look').children[1].textContent = found[looking] === 'none' ? 'A sleeping device sends no picture. Wake it, and it shows up here.' : '';
  }

  // Notice devices being plugged in or removed while the launcher is on screen.
  function checkPorts() {
    if (watching || dimmed || (finding && document.hidden)) return;
    TV.connected().then(function (now) {
      if (watching || dimmed || (finding && document.hidden)) return;
      var list = now.map(function (p) { return p.port; }), key = JSON.stringify(now);
      if (key === seen) return;
      seen = key;
      var added = list.filter(function (n) { return connected.indexOf(n) < 0; });
      if (finding) PORTS.forEach(function (n) {
        if (n !== looking && (connected.indexOf(n) >= 0) !== (list.indexOf(n) >= 0)) delete found[n];
      });
      var before = current(); connected = list; learn(now); render();
      // A device that wakes up or is plugged in while every port is shown is probably the one being looked for.
      if (finding) { if (added.length && !unseen.length && !picking && !naming && !watching && added.indexOf(looking) < 0) check(added[0]); return; }
      var after = current();
      var woke = after && $('status').textContent === 'No signal' && list.indexOf(after.port) >= 0;
      if (page === 0 && !picking && (woke || (before && before.port) !== (after && after.port))) startPreview();
    }, function () { /* the port list is a convenience; everything else works without it */ });
  }

  // The only message is a failure to open a device, and it closes by itself.
  function say(text) { clearTimeout(noticeTimer); $('message').textContent = text || ''; }
  function notice(text) { say(text); noticeTimer = setTimeout(say, NOTICE_TIME); }
  function add(parent, tag, cls, text) {
    var el = document.createElement(tag); el.className = cls || ''; if (text) el.textContent = text;
    parent.appendChild(el); return el;
  }
  function art(id, big) { return '<img src="art/' + id + (big ? '-big' : '') + '.png" alt="">'; }
  function svg(id) { return '<svg><use href="#' + id + '"></use></svg>'; }
  function clicks(el, fn) { el.addEventListener('click', function () { if (!wake()) fn(); }); }

  PAGES.forEach(function (p, i) {
    var li = add($('menu'), 'li'); li.innerHTML = svg('i-' + p.icon); add(li, 'span', '', p.name);
    clicks(li, function () { go(i, false); });
  });
  TYPES.forEach(function (t, i) {
    var c = add($('choices'), 'div', 'choice'); add(c, 'div', 'art ' + t[0]).innerHTML = art(t[0]); add(c, 'span', '', t[1]);
    clicks(c, function () { choice = i; assign(); });
  });

  function makePorts(all) {
    $('ports').textContent = ''; $('ports').dataset.key = all;
    all.forEach(function (n) {
      var c = add($('ports'), 'div', 'card'), text;
      add(c, 'div', 'art').innerHTML = art('none'); text = add(c, 'div', 'text');
      add(text, 'span', '', portName(n)); add(text, 'small'); add(text, 'small'); add(text, 'small');
      clicks(c, function () { pauseSweep(); if (n === looking) openPort(); else check(n); });
    });
  }

  // Tiles, pictures and glows are kept and moved around, so the TV never has to load an image twice.
  var made = {};
  function make(d) {
    var c = document.createElement('div'); c.className = 'card'; add(c, 'div', 'art ' + d.id).innerHTML = art(d.id);
    add(c, 'div', 'handle').innerHTML = svg('i-move');
    var text = add(c, 'div', 'text'), view = document.createElement('div'), glow = document.createElement('img');
    add(text, 'span'); add(text, 'small', '', 'HDMI ' + d.port);
    view.className = 'view ' + d.id; view.innerHTML = art(d.id, true); glow.src = 'art/' + d.id + (state.glass ? '-glass.webp' : '-glow.png');
    var fill = null;   // glass only: covers the video opening while there is no video
    if (state.glass) { fill = document.createElement('img'); fill.src = 'art/' + d.id + '-fill.webp'; }
    clicks(c, function () { inSide = false; focus = d.port; render(); if (!arranging) open(); });
    return { card: c, view: view, glow: glow, fill: fill };
  }
  function drawCards(list) {
    var key = state.glass + JSON.stringify(list), used = {};
    if (key === drawn) return;
    drawn = key; $('cards').className = list.length > 3 ? 'four' : '';
    (list.length ? list : [{ id: 'none', port: 0 }]).forEach(function (d) {
      var k = d.port + d.id + state.glass, t = made[k] || (made[k] = make(d));
      used[k] = true;
      t.card.querySelector('span').textContent = d.name;
      if (d.port) $('cards').appendChild(t.card);
      $('stage').appendChild(t.view); $('glow').appendChild(t.glow); if (t.fill) $('plug').appendChild(t.fill);
    });
    Object.keys(made).forEach(function (k) {
      if (!used[k]) { [made[k].card, made[k].view, made[k].glow, made[k].fill].forEach(function (el) { if (el) el.remove(); }); delete made[k]; }
    });
  }
  function render() {
    var list = devices(), d = current(), p = PAGES[page], at = d ? list.findIndex(function (x) { return x.port === d.port; }) : 0;
    document.body.dataset.theme = state.theme;
    document.body.classList.toggle('glass', state.glass);
    document.body.classList.toggle('rail', inSide);
    document.body.classList.toggle('sub', page !== 0 || !!picking || !!naming);
    document.body.classList.toggle('arranging', arranging && !naming);
    $('side').className = inSide ? 'open' : '';
    [].forEach.call($('menu').children, function (li, i) {
      li.className = i === page ? (inSide ? 'on' : 'current') : '';
    });
    $('home').hidden = page !== 0 || !!picking || !!naming; $('page').hidden = page === 0 || finding || !!picking || !!naming;
    $('finder').hidden = !finding || !!picking || !!naming; if (finding) drawPorts();
    $('picker').hidden = !picking || !!naming; $('namer').hidden = !naming;
    $('tip').textContent = !arranging || naming ? '' : held ? 'Up or down to move it. Enter to drop it.' : 'Enter to pick up. Right to rename. Back when done.';
    drawCards(list);
    ['stage', 'glow', 'plug'].forEach(function (id) {
      [].forEach.call($(id).children, function (el, i) { el.classList.toggle('on', i === at); });
    });
    [].forEach.call($('cards').children, function (el, i) { 
      var mine = list[i].port === d.port;
      el.classList.toggle('on', mine && !inSide); el.classList.toggle('held', mine && held);
    });
    $('nothing').hidden = !!d;
    if (picking) {
      $('question').textContent = 'What is on HDMI ' + picking + '?';
      [].forEach.call($('choices').children, function (el, i) { el.classList.toggle('on', i === choice); });
    }
    if (p.rows) {
      $('rows').textContent = '';
      $('title').textContent = p.name;
      $('hint').textContent = page === 1 ? 'Picture and sound settings stay in the TV\u2019s own menu.' : '';
      p.rows.forEach(function (r, i) {
        var el = add($('rows'), 'div', 'row' + (i === row && !inSide ? ' on' : ''));
        add(el, 'span', '', r.label);
        add(el, 'b', r.toggle ? 'toggle ' + r.text().toLowerCase() : '', r.text());
        clicks(el, function () { inSide = false; row = i; r.act(); render(); });
      });
    }
    tick();
  }
  function tick() {
    var now = new Date(), h = now.getHours(), m = ('0' + now.getMinutes()).slice(-2);
    var text = state.clock24 ? ('0' + h).slice(-2) + ':' + m : (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM');
    if ($('clock').textContent !== text) $('clock').textContent = text;
  }
  // Burn-in protection: still elements move 2px a minute within an area of 12 by 14 pixels.
  // The stage stays put because the live video has to line up with it.
  var minute = 0;
  function sweep(t, steps) { t %= 2 * steps; return Math.min(t, 2 * steps - t); }
  function drift() {
    minute++;
    document.body.style.setProperty('--dx', sweep(minute + 3, 6) * 2 - 6 + 'px');
    document.body.style.setProperty('--dy', sweep(minute + 3, 7) * 2 - 6 + 'px');
  }
  function openList(key, choices) {
    menu = { key: key, choices: choices, at: Math.max(0, choices.findIndex(function (c) { return c[0] === state[key]; })) };
    $('list').textContent = '';
    choices.forEach(function (c, i) {
      clicks(add($('list'), 'li', '', c[1]), function () { menu.at = i; closeList(true); });
    });
    drawList();
  }
  function drawList() {
    $('list').hidden = !menu;
    if (menu) [].forEach.call($('list').children, function (el, i) { el.className = i === menu.at ? 'on' : ''; });
  }
  function closeList(keep) {
    if (keep) { state[menu.key] = menu.choices[menu.at][0]; save(); }
    menu = null; drawList(); render(); wake();
  }
  // Arranging happens on the home screen, with the live preview off.
  function arrange() { go(0, false); arranging = true; held = false; stopPreview(); render(); }
  function move(step) {
    var shown = devices().map(function (d) { return d.port; }), i = shown.indexOf(current().port), other = shown[i + step];
    if (!other) return;
    var order = ordered(), a = order.indexOf(shown[i]), b = order.indexOf(other);
    order[a] = other; order[b] = shown[i]; state.order = order; save();
  }
  function rename(port) {
    naming = port; stopPreview(); render();
    $('name').value = state.names[port] || tvNames[port] || ''; $('name').focus();
  }
  function named(keep) {
    var text = $('name').value.trim();
    if (keep) { if (text) state.names[naming] = text; else delete state.names[naming]; save(); }
    naming = 0; $('name').blur(); render(); startPreview();
  }
  function go(to, side) { arranging = held = finding = false; unseen = []; page = to; inSide = side; row = 0; picking = 0; say(''); render(); startPreview(); }
  function open() {
    var d = current();
    if (!d) return;
    if (d.id === 'new') return pick(d.port);
    clearPreview();
    watching = true; say(''); tv(d.port, true, d.name);
  }
  function openPort() {
    pauseSweep(); clearPreview(); if (!other(looking)) focus = looking;
    watching = true; say(''); tv(looking, true, portName(looking));
  }
  // A phone shortcut starts a helper app, which asks for an HDMI port. The TV may load the launcher twice
  // while that happens, so the request is kept for a few seconds. Returns true if a device was opened.
  var lastAsk = 0;
  function openAsked() {
    var ask = TV.asked(), kept = null, now = Date.now();
    if (ask) lastAsk = ask.time;
    try { kept = JSON.parse(localStorage.getItem('asked')); } catch (e) { /* no earlier request */ }
    if (ask && PORTS.indexOf(ask.port) >= 0 && !(kept && kept.time === ask.time)) { kept = ask; keepAsked(ask); }
    if (!kept || !kept.port || Math.abs(now - kept.time) > ASK_AGE) return false;
    var port = kept.port, d = devices().find(function (x) { return x.port === port; });
    wake(); clearTimeout(autostart); autostart = null;
    naming = 0; menu = null; drawList(); $('log').hidden = true;
    focus = port; go(0, false); clearPreview();
    watching = true; tv(port, true, d ? d.name : 'HDMI ' + port);
    return true;
  }
  // The TV gives no signal when a request reaches a launcher that is already open, so look for new ones.
  function checkAsked() { var ask = TV.asked(); if (ask && ask.time !== lastAsk) openAsked(); }
  function keepAsked(ask) { try { localStorage.setItem('asked', JSON.stringify(ask)); } catch (e) { /* works unless the page reloads */ } }
  // Once a button is pressed the request is done, so a reload must not open it again.
  function forgetAsked() {
    var ask = TV.asked();
    try { if (ask || localStorage.getItem('asked')) keepAsked({ port: 0, time: ask ? ask.time : 0 }); } catch (e) { /* as above */ }
  }
  function pick(port) {
    picking = port;
    var i = TYPES.findIndex(function (t) { return t[0] === state.slots[port]; });
    choice = i >= 0 ? i : 0;
    say(''); stopPreview(); render();
  }
  function assign() {
    var id = TYPES[choice][0], port = picking, was = state.slots[picking];
    // "Nothing" on a port that is in use means: stop showing it.
    state.slots[port] = id !== 'none' ? id : connected.indexOf(port) >= 0 ? 'hidden' : 'empty';
    if (state.slots[port] !== was) delete state.names[port];
    state.set[port] = id !== 'none';
    save(); picking = 0; focus = port;
    if (id === 'other' && was !== 'other') return rename(port);
    render(); startPreview();
  }

  // Dims the launcher to protect the OLED panel. Returns true if this press only woke it.
  function wake() {
    var was = dimmed; dimmed = false; $('dim').className = ''; clearTimeout(idleTimer);
    if (state.dim) idleTimer = setTimeout(function () {
      if (watching) return;
      dimmed = true; $('dim').className = 'on'; stopPreview();
    }, state.dim * 60000);
    if (was) { startPreview(); checkPorts(); }
    return was;
  }

  // Diagnostics: how long button presses take to reach the screen, and what the TV answered.
  var presses = [];
  function timed(e) {
    var start = performance.now(), waited = Math.round(start - e.timeStamp);
    onKey(e);
    var work = Math.round(performance.now() - start);
    requestAnimationFrame(function () { setTimeout(function () {
      presses.push(waited + '+' + work + '+' + Math.round(performance.now() - start - work)); if (presses.length > 12) presses.shift();
    }, 0); });
  }
  function showLog() {
    TV.details().catch(function (e) { return 'Details unavailable: ' + e.name; }).then(function (text) {
      $('log').textContent = 'Launcher 0.17.0   ' + navigator.userAgent + '\n\n' + text + '\n\nButton presses, ms (wait+code+draw): ' + presses.join('  ') +
        '\n\n' + TV.history.join('\n') + '\n\nLast times hidden:\n' + hides().join('\n') + '\n\nPress any button to close.';
      $('log').hidden = false;
    });
  }

  function onKey(e) {
    var k = e.keyCode;
    if (naming) {   // the on-screen keyboard owns every other key; 65376 and 65385 are its Done and Cancel
      wake();
      if (k === 13 || k === 65376) { e.preventDefault(); named(true); }
      else if (k === 10009 || k === 27 || k === 65385) { e.preventDefault(); named(false); }
      return;
    }
    var back = k === 10009 || k === 27 || k === 8;
    var ok = k === 13, left = k === 37, up = k === 38, right = k === 39, down = k === 40;
    if (!back && !ok && !left && !up && !right && !down) return;
    e.preventDefault();
    forgetAsked();
    if (wake()) return;
    if (!$('log').hidden) { $('log').hidden = true; return; }
    if (autostart) { clearTimeout(autostart); autostart = null; say(''); return startPreview(); }
    if (watching) { if (back) { watching = false; say(''); tv(0); startPreview(); checkPorts(); } return; }
    say('');
    if (menu) {
      if (back || left) return closeList(false);
      if (ok || right) return closeList(true);
      menu.at = Math.max(0, Math.min(menu.choices.length - 1, menu.at + (up ? -1 : 1)));
      return drawList();
    }
    if (arranging) {
      if (ok) held = !held;
      else if (up || down) {
        if (held) move(up ? -1 : 1);
        else { var near = devices(), at = near.findIndex(function (d) { return d.port === current().port; }) + (up ? -1 : 1); if (near[at]) focus = near[at].port; }
      } else if (held) { if (back) held = false; }
      else if (right) { if (current() && current().id !== 'new') return rename(current().port); }
      else { arranging = false; startPreview(); }
      return render();
    }
    if (picking) {
      if (back) { picking = 0; render(); return startPreview(); }
      if (ok) return assign();
      var next = choice + (left ? -1 : right ? 1 : up ? -PICKER_COLUMNS : PICKER_COLUMNS);
      var sameRow = Math.floor(next / PICKER_COLUMNS) === Math.floor(choice / PICKER_COLUMNS);
      if (next >= 0 && next < TYPES.length && (up || down || sameRow)) choice = next;
      return render();
    }
    if (finding) {   // any button pauses the automatic sweep
      pauseSweep();
      if (ok) return openPort();
      if (right) { if (!other(looking)) pick(looking); return; }
      if (back || left) return go(1, false);
      var all = spots(), to = all[all.indexOf(looking) + (up ? -1 : 1)];
      if (to) check(to);
      return;
    }
    if (inSide) {
      if (back) return go(0, false);
      if (up && page > 0) return go(page - 1, true);
      if (down && page < PAGES.length - 1) return go(page + 1, true);
      if (ok || right) { inSide = false; render(); }
      return;
    }
    if (back) { inSide = true; return render(); }
    if (page === 0) {
      if (ok) return open();
      var list = devices(), i = list.findIndex(function (d) { return d.port === (current() || {}).port; });
      if (left) inSide = true;
      else if ((up && i > 0) || (down && i < list.length - 1)) { focus = list[i + (up ? -1 : 1)].port; startPreview(); }
    } else {
      var rows = PAGES[page].rows;
      if (left) inSide = true;
      if (up && row > 0) row--;
      if (down && row < rows.length - 1) row++;
      if (ok || (right && rows[row].text())) rows[row].act();
    }
    render();
  }

  document.addEventListener('keydown', timed);
  // Home button: apps cannot catch it, so when it hides the launcher, the launcher returns to the front.
  // A second press within HOME_AGAIN is left alone and opens Samsung's home screen.
  // The TV reloads the launcher when it returns, so the time of the last press is stored, not kept in memory.
  var HOME_AGAIN = 3000, hiddenAt = 0;
  try { hiddenAt = Number(localStorage.getItem('hiddenAt')) || 0; } catch (e) { /* second press just returns again */ }
  var returning = false, leaving = false;
  // A device that wakes up can make the TV switch to its input by itself (HDMI-CEC, which Samsung calls Anynet+).
  // That hides the launcher exactly like Home does, and returning would fight the device for the screen.
  // It happens just after the TV starts or a device is opened, so the launcher stays away if hidden then.
  var START_GRACE = 20000, OPEN_GRACE = 10000, RELOAD_TIME = 10000, ASLEEP = 10000;
  var yielded = false, aliveAt = Date.now();
  // A load caused by the launcher's own return is not a start.
  var startedAt = Math.abs(aliveAt - hiddenAt) < RELOAD_TIME ? 0 : aliveAt;
  // Standby can freeze the page without hiding it. A gap in this heartbeat means the TV has just woken.
  function alive() { var now = Date.now(); if (now - aliveAt > ASLEEP) startedAt = now; aliveAt = now; }
  // Kept across reloads for Diagnostics, because the launcher usually reloads when it returns.
  function hides() { try { return JSON.parse(localStorage.getItem('hides')) || []; } catch (e) { return []; } }
  function logHide(now, what) {
    var ago = function (t) { return t ? Math.round((now - t) / 1000) + 's' : '-'; };
    var line = new Date(now).toTimeString().slice(0, 8) + '  ' + what + '   since start ' + ago(startedAt) + ', since opening ' + ago(openedAt);
    try { localStorage.setItem('hides', JSON.stringify(hides().concat(line).slice(-5))); } catch (e) { /* only for diagnostics */ }
  }
  document.addEventListener('visibilitychange', function () {
    var now = Date.now();
    if (document.hidden) {
      if (!state.home || leaving) return;
      alive();
      if (now - startedAt < START_GRACE || now - openedAt < OPEN_GRACE) {
        logHide(now, 'stayed away');
        yielded = true; returning = watching = false;
        clearTimeout(autostart); autostart = null; clearPreview();
        return;
      }
      returning = Math.abs(now - hiddenAt) > HOME_AGAIN; hiddenAt = now;
      try { localStorage.setItem('hiddenAt', now); } catch (e) { /* as above */ }
      logHide(now, returning ? 'came back' : 'second Home press');
      if (returning) TV.comeBack();
      return;
    }
    // Back within a moment means Home was pressed: show the launcher. Later means standby or another app:
    // the TV may have dropped the video window, so open the same device again.
    var home = returning && now - hiddenAt < HOME_AGAIN;
    var away = yielded;
    returning = yielded = false; seen = ''; wake();
    if (!home) startedAt = aliveAt = now;
    if (openAsked()) return;
    if (home || away) { if (watching || away) tv(0); watching = false; checkPorts(); return go(0, false); }
    if (watching && wanted && wanted.full) tv(wanted.port, true, wanted.name); else { watching = false; checkPorts(); startPreview(); }
  });
  setInterval(tick, 5000); setInterval(checkPorts, PORT_CHECK); setInterval(drift, 60000);
  setInterval(checkAsked, ASK_CHECK); setInterval(alive, 1000);
  setInterval(monitor, 2000);
  render(); wake(); checkPorts();
  if (openAsked()) { /* a phone shortcut chose the device */ }
  else if (state.autostart && typeName(state.slots[state.last])) {
    // Any button during this short wait keeps the launcher open.
    autostart = setTimeout(function () { autostart = null; open(); }, AUTOSTART_DELAY);
  } else startPreview();
})();
