# Simple Samsung Shortcuts

**A fast, ad-free home screen for Samsung TVs that takes you straight to your HDMI devices, from the remote or your phone.**

![Glass launcher home screen, with Apple TV selected](docs/glass.png)

## Liquid Glass: a calmer way to switch inputs

The optional **Glass look** brings a macOS-inspired material treatment to a remote-first TV interface: floating translucent input plates, a sculpted preview rim, a compact glass clock, and an understated selection edge, and original hardware illustrations with muted metal finishes. Focus is communicated through brightness, depth and movement rather than a heavy glowing border.

| Light Glass | Black Glass |
|---|---|
| ![Glass in the light theme, with Switch selected](docs/glass-light.png) | ![Glass in the black theme, with Steam Deck selected](docs/glass-black.png) |

Enable it in **[Appearance → Glass look](docs/glass-settings.png)**. Glass works with the Dark, Light and Black themes, and with live HDMI preview.

- **Remote-first motion:** the focused device shifts gently towards the preview, its artwork lifts slightly, and the focus rim fades in. Device art and ambient colour crossfade over 140–240 ms.
- **Built for Tizen:** the translucent surfaces use static gradients, pre-rendered device illustrations and colour backdrops, plus static edge highlights, not live backdrop blur or filters. Navigation is never delayed by an animation.
- **OLED-friendly:** no continuous shimmer or ambient animation. Existing dimming and pixel shifts still apply. Reduced-motion preferences disable UI motion where supported.

These are actual 1920×1080 screenshots of the refreshed desktop simulation, not mockups. Recreate them with `node dev/shots.js glass glass-light glass-black glass-settings`; GitHub Actions also captures them as a preview artifact. The refreshed skin still needs on-TV performance verification on the S95B.

## Why this launcher?

Samsung's home screen is built around streaming apps and ads. If everything you watch or play comes from a box plugged into HDMI, it's just in the way. This launcher shows your devices, opens the one you pick, and does very little else.

- **One tile per device.** Names come from the TV's own input list. You can rename and reorder them.
- **Live preview** of the selected device (optional).
- **Home button support.** Press Home once to return to the launcher, or twice quickly for Samsung's screen. In the first 20 seconds after the TV starts, or 10 after opening a device, one press goes to Samsung's screen: a device waking up can switch the TV to its own input then, and the launcher stays out of its way.
- **Port finder.** Not sure which port something is on? Inputs > See every port live checks each one and shows its picture, including the antenna and any other inputs your TV has.
- **Phone shortcuts.** Open a device from iPhone Shortcuts, Siri, a Mac, or anything that can send a web request.
- **Three themes**, plus an optional glass look.
- **OLED care.** It dims when idle, and still elements shift slightly every minute.
- **No accounts, no tracking, no internet use.** Plain HTML, CSS and JavaScript with no dependencies.

It's a normal app, not a modified TV: nothing is unlocked or replaced, and you remove it like any other app.

> Built for and tested on one TV: a 2022 Samsung S95B (Tizen 6.5). It targets Tizen 6.0 and later, but other models are untested. This is a personal project, not affiliated with Samsung or any of the device makers named here.

## Other launcher views

| | |
|---|---|
| ![Default home screen](docs/home.png) Classic dark look | ![Switch selected](docs/switch.png) Device artwork and colour |
| ![Light theme](docs/light.png) Light theme (there is also pure black) | ![General settings](docs/settings.png) Settings |
| ![Choosing what is on an HDMI port](docs/devices.png) Choosing what is plugged in | ![Arranging devices](docs/arrange.png) Reordering and renaming |
| ![Every port](docs/ports.png) Finding out which port a device is on | |

These come from the PC simulation, so the font differs slightly from the TV's.

## Try it without a TV

You need [Node.js](https://nodejs.org).

```
node dev/serve.js
```

Open http://localhost:8137 in a window at least 1920x1080, or zoom out. Use the arrow keys, Enter, and Escape for Back. The simulation has pretend devices, so you can work on nearly everything from a PC.

## Install it on your TV

1. **Install the Tizen SDK** from Samsung or Tizen, with the TV extensions and the Samsung certificate extension.
2. **Turn on Developer Mode.** On the TV, open Apps, enter `12345`, turn Developer Mode on, and enter your PC's IP address. Then unplug the TV for a moment. Standby from the remote may not be enough.
3. **Connect:** `sdb connect TV-ADDRESS`
4. **Create a certificate** for your TV (see the next section).
5. **Package and install:**

   Copy `config.xml`, `index.html`, `style.css`, `tv.js`, `main.js`, `icon.png` and the `art` folder to an empty folder, so development files stay out of the app. Then run:

   ```
   tizen package -t wgt -s YOUR-PROFILE -o out -- APP-FOLDER
   tizen install -n Launcher.wgt -s TV-ADDRESS:26101 -- out
   ```

6. **Make it the first thing you see (optional).** In the TV's settings, find Start Screen Options, turn "Start with Smart Hub Home" off and "Autorun Last App" on. Names vary by model.

`TV-TEST.md` has a checklist for the real TV.

## Certificates: what they are and why you need one

A Samsung TV won't install an app unless it's signed. The signature tells the TV two things: **who made the app**, and **that it's allowed on this TV**. Each has its own certificate:

| Certificate | What it proves | If you lose it |
|---|---|---|
| **Author** | Who made the app. An update must be signed by the same author as the version already installed, so nobody else can replace your app with theirs. | It can't be recovered. You'd uninstall the app and start again with a new one, losing its settings. |
| **Distributor** | Which TVs the app may be installed on. It holds a list of device IDs (DUIDs). | Make a new one. |

This is why there's no ready-made download here: a package signed for one TV won't install on another. Everyone signs their own copy, which is free.

**To create yours:**

1. Connect to the TV first, so the tool can read its device ID.
2. Open **Certificate Manager** in the Tizen SDK and add a new **Samsung** profile for **TV**. Its name is what you use as `YOUR-PROFILE`.
3. Create an author certificate. You sign in with a Samsung account and choose a password.
4. Create a distributor certificate and check that your TV's device ID is listed.

**Look after it:**

- **Back up** the certificate folder and its password.
- **Never commit or share it.** Anyone with both could sign apps as you. `.gitignore` already blocks the usual file types.
- **Certificates expire.** Check the date in Certificate Manager. To renew, make a new profile that reuses your existing author certificate, so updates keep working.

Samsung's own guides: [creating certificates](https://developer.samsung.com/smarttv/develop/tools/additional-tools/vscode/creating-certificates.html) and [updating an app](https://developer.samsung.com/tv-seller-office/faq/application-update.html).

## Phone shortcuts

The TV can open an installed app when it gets a web request, but on the TV tested it drops any extra information sent along, such as which device you want. So there is one tiny helper app per HDMI port. It passes its port number to the launcher and closes.

```
phone  ->  "open the HDMI 2 helper"  ->  helper  ->  launcher opens HDMI 2
```

Write the four helpers, then package and install each one the same way as the launcher:

```
node dev/helpers.js FOLDER
```

Then send a **POST** request to:

```
http://TV-ADDRESS:8001/api/v2/applications/MinHdmi002.HDMI2
```

Change both 2s for another port. In iPhone or Mac Shortcuts, use **Get Contents of URL** with the method set to **POST**. Your phone must be on the same network as the TV. Reserve the TV's address in your router so it doesn't change.

## Make it your own

| File | What it does |
|---|---|
| `main.js` | Everything you see and press: tiles, settings, buttons |
| `tv.js` | The only file that talks to the TV, plus the PC simulation |
| `style.css` | Layout, themes and device colours |
| `art/` | Ready-made images, drawn from `dev/art.svg` |
| `helper/` | The phone shortcut helper |
| `dev/` | PC tools. Not part of the app |

### Add a device type

For example, a turntable:

1. **`main.js`**: add it to `TYPES`.
   ```js
   ['turntable', 'Turntable'],
   ```
2. **`main.js`**, optional: add it to `NAMES`, so it's recognised by the name the TV gives it.
   ```js
   [/turntable|vinyl/i, 'turntable'],
   ```
3. **`style.css`**: give it dark, middle and light colours, on one line next to the others.
   ```css
   .turntable { --a: #1c1410; --b: #5e4232; --c: #cfae94; }
   ```
4. **`dev/art.svg`**: draw it as `<symbol id="art-turntable" viewBox="0 0 320 180">`.
5. Run `node dev/bake.js` to create its images. This needs Chrome; the path is at the top of the file.

It then appears in the device picker, tiles and previews.

### Add a setting

Give it a starting value in `state`, then add a row to a page in `PAGES`:

```js
setting('Show clock', 'showClock', ONOFF)
```

Saving is automatic. For anything other than on and off, pass a list such as `[['a', 'First'], ['b', 'Second']]`. Two or three choices switch in place, and more than three open a list. Use the value anywhere as `state.showClock`.

### Add a theme

Copy the `body[data-theme="black"]` line in `style.css`, rename it and change the colours. Then add it to the Theme setting in `main.js`.

### Control it from something else

Anything that can send a POST request can use the helpers: a home automation system, a stream deck, or a script.

```
curl -X POST http://TV-ADDRESS:8001/api/v2/applications/MinHdmi002.HDMI2
```

### Support another kind of TV

`main.js` never talks to the TV directly. It only uses the functions in `tv.js`, such as `show`, `hide`, `connected` and `signal`. The simulation in that file is a small working example of what a new version needs.

### Lessons from the real TV

- **Animate only images, opacity and position.** Animated vector art and gradients took 200 to 500 ms per frame.
- **Keep everything within 1920 pixels.** If anything sticks out, the TV zooms out and shows a white border.
- **Avoid newer CSS and JavaScript.** The TV used here has a browser engine from 2020 (Chromium 85).
- **Expect reloads.** Returning to the front can restart the page, so save anything that matters.

After changing how things look, run `node dev/shots.js` to retake the screenshots above.

### Run the tests

```
node dev/test.js
```

This runs the launcher in a hidden Chrome window and takes under a minute. It needs Node.js 22 or later and Chrome, with no packages to install. Add words to run only matching tests, such as `node dev/test.js phone`. GitHub runs them on every push.

The tests cover the launcher's logic and layout, not the real TV. Picture, sound, speed and the remote still need a check with `TV-TEST.md`.

## Privacy and security

- The launcher makes no internet requests. Its settings stay on the TV.
- The phone shortcuts use a feature the TV already has. Other devices on your network may be able to open apps the same way, so keep guests on a guest network, and never forward the TV's ports to the internet.
- Developer Mode is needed to install and update. I haven't tested whether the launcher keeps working with it off.
