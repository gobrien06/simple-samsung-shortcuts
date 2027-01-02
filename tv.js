// TV access. Uses Samsung's documented APIs on the TV, and a simulation in a PC browser.
// A port is a number for HDMI, or the TV's own type and number for anything else, such as 'TV1' or 'AV1'.
// show(port, rect, method): rect is [x, y, width, height] in pixels, or null for full screen.
// method (full screen only): A video in front, B video behind a cleared page.
var TV = (function () {
  'use strict';
  var history = [];   // recent TV requests and answers, shown under General > Diagnostics
  function note(text) { history.push((performance.now() / 1000).toFixed(1) + 's  ' + text); if (history.length > 14) history.shift(); }
  function brief(s) { return s ? s.type + s.number + (s.signal === undefined ? '' : ' signal=' + s.signal) : 'none'; }
  function title(port) { return typeof port === 'number' ? 'HDMI' + port : port; }
  if (window.tizen && tizen.tvwindow) {
    var app = tizen.application.getCurrentApplication();   // kept: looking it up takes the TV over 20 ms
    return {
      simulated: false,
      history: history,
      details: function () {
        return new Promise(function (ok, fail) {
          tizen.systeminfo.getPropertyValue('VIDEOSOURCE', function (v) {
            var now = 'unknown', size = 'unknown';
            try { now = brief(tizen.tvwindow.getSource('MAIN')); } catch (e) { now = e.name; }
            try { var r = tizen.tvwindow.getVideoResolution('MAIN'); size = r.width + 'x' + r.height + ' ' + r.frequency + 'Hz'; } catch (e) { size = e.name; }
            ok('Connected: ' + v.connected.map(brief).join(', ') + '\nNot connected: ' + v.disconnected.map(brief).join(', ') +
              '\nCurrent source: ' + now + '   Video: ' + size);
          }, fail);
        });
      },
      show: function (port, rect, method) {
        return new Promise(function (ok, reject) {
          var fail = function (e) { note(title(port) + ' failed: ' + e.name + ' ' + e.message); reject(e); };
          note(title(port) + (rect ? ' preview' : ' full screen, way ' + method) + ' requested');
          tizen.systeminfo.getPropertyValue('VIDEOSOURCE', function (v) {
            // A sleeping console may be listed as disconnected, so look in both lists.
            var source = v.connected.concat(v.disconnected).find(function (s) {
              return s.type + s.number === title(port);
            });
            if (!source) return fail(new Error(title(port) + ' not found'));
            var area = (rect || [0, 0, 1920, 1080]).map(function (n) { return n + 'px'; });
            var layer = rect || method === 'B' ? 'BEHIND' : 'FRONT', signal;
            function setSource(next) {
              tizen.tvwindow.setSource(source, function (now) {
                note('source set: ' + brief(now)); signal = now.signal; next();
              }, fail, 'MAIN');
            }
            function done() {
              if (!rect) setTimeout(function () {
                try { var s = tizen.tvwindow.getVideoResolution('MAIN'); note('video after 3s: ' + s.width + 'x' + s.height); }
                catch (e) { note('video after 3s: ' + e.name); }
              }, 3000);
              ok({ signal: signal });
            }
            try {
              // Open the video window first, then choose what it shows (the order in Samsung's guide).
              tizen.tvwindow.show(function (r) {
                note('window shown ' + layer + ': ' + [].join.call(r || [], ' '));
                try { setSource(done); } catch (e) { fail(e); }
              }, fail, area, 'MAIN', layer);
            } catch (e) { fail(e); }
          }, fail);
        });
      },
      // The TV reports false for a moment after switching, so ask more than once.
      signal: function () { try { return tizen.tvwindow.getSource('MAIN').signal !== false; } catch (e) { return true; } },
      // Unlike the playback fallback, the monitor must not mistake missing signal data for a picture.
      picture: function () {
        try { var signal = tizen.tvwindow.getSource('MAIN').signal; return typeof signal === 'boolean' ? signal : null; }
        catch (e) { return null; }
      },
      connected: function () {   // [{port, name}], name as shown in the TV's own source list
        return new Promise(function (ok, fail) {
          tizen.systeminfo.getPropertyValue('VIDEOSOURCE', function (v) {
            ok(v.connected.filter(function (s) { return s.type === 'HDMI'; }).map(function (s) {
              return { port: s.number, name: s.editName || '' };
            }).sort(function (a, b) { return a.port - b.port; }));
          }, fail);
        });
      },
      others: function () {   // inputs that are not HDMI: [{port, type, number, name, connected}]. MEDIA is the TV's own player, not a port.
        return new Promise(function (ok, fail) {
          tizen.systeminfo.getPropertyValue('VIDEOSOURCE', function (v) {
            ok(v.connected.concat(v.disconnected).filter(function (s) { return s.type !== 'HDMI' && s.type !== 'MEDIA'; }).map(function (s) {
              return { port: s.type + s.number, type: s.type, number: s.number, name: s.editName || '', connected: v.connected.indexOf(s) >= 0 };
            }).sort(function (a, b) { return a.port < b.port ? -1 : 1; }));
          }, fail);
        });
      },
      hide: function () {
        return new Promise(function (ok, fail) { tizen.tvwindow.hide(ok, fail, 'MAIN'); });
      },
      // Bring the launcher back in front after the Home button hid it.
      comeBack: function () {
        note('hidden: coming back');
        try {
          tizen.application.launch(app.appInfo.id,
            function () { note('come back accepted'); }, function (e) { note('come back failed: ' + e.name + ' ' + e.message); });
        } catch (e) { note('come back failed: ' + e.name + ' ' + e.message); }
      },
      // The HDMI port a helper app asked for: {port, time}, or null.
      asked: function () {
        try {
          var data = app.getRequestedAppControl().appControl.data;
          var hit = data.find(function (d) { return d.key === 'hdmi'; });
          return hit ? { port: Number(hit.value[0]), time: Number(hit.value[1]) } : null;
        } catch (e) { return null; }
      },
      exit: function () { app.exit(); }
    };
  }
  var box = document.getElementById('mock');
  function later(fn) {
    return new Promise(function (ok, fail) {
      setTimeout(function () { try { ok(fn()); } catch (e) { fail(e); } }, 150);
    });
  }
  return {
    simulated: true,
    history: history,
    details: function () { return later(function () { return 'Simulated. Connected: ' + TV.plugged.join(', '); }); },
    fail: false,   // set true in the console to test an input error
    exited: false,
    dark: [],   // ports that send no picture
    showing: 0,
    awake: true,   // set false to simulate a device that sends no picture
    names: { 1: 'Apple TV' },   // what the TV calls each device
    plugged: [1, 2, 3],   // change in the console to simulate plugging devices in
    connected: function () { return later(function () { return TV.plugged.slice().sort().map(function (n) { return { port: n, name: TV.names[n] || '' }; }); }); },
    extra: [],   // other inputs, such as { port: 'TV1', type: 'TV', number: 1, name: '', connected: true }
    others: function () { return later(function () { return TV.extra.slice(); }); },
    signal: function () { return TV.awake && TV.dark.indexOf(TV.showing) < 0; },
    picture: function () { return TV.signal(); },
    show: function (port, rect, method) {
      return later(function () {
        note(title(port) + (rect ? ' preview' : ' full screen, way ' + method));
        if (TV.fail) throw new Error('simulated failure');
        TV.showing = port;
        box.textContent = 'Simulated ' + (typeof port === 'number' ? 'HDMI ' : '') + port;
        box.className = rect ? 'preview' : 'full';
        box.style.left = rect ? rect[0] + 'px' : ''; box.style.top = rect ? rect[1] + 'px' : '';
        box.hidden = false;
        return { signal: typeof port !== 'number' || TV.plugged.indexOf(port) >= 0 };
      });
    },
    hide: function () { return later(function () { box.hidden = true; }); },
    returns: 0,   // how often the launcher asked to come back
    comeBack: function () { TV.returns++; },
    ask: null,   // set to {port, time} to simulate a helper app
    asked: function () { return TV.ask; },
    exit: function () { TV.exited = true; }
  };
})();
