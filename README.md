# TV launcher

A small home screen for Samsung Tizen TVs (6.0 or later) that opens HDMI devices with a live preview.

- `index.html`, `style.css`, `main.js`: the launcher
- `tv.js`: Samsung TV access, with a simulation for PC browsers
- `art/`: ready-made images. Change `dev/art.svg` or the colours in `style.css`, then run `node dev/bake.js` (uses Chrome)
- `node dev/serve.js`: opens the simulation at http://localhost:8137
- `helper/`: a tiny app per HDMI port, so a phone can open that port. `node dev/helpers.js <folder>` writes all four, ready to package
- `TV-TEST.md`: checks to run on the real TV

To install, package these files with the Tizen SDK using your own Samsung certificate, with the TV in Developer Mode.
Content must never stick out past 1920px, and only images should be animated: the TV zooms out or stutters otherwise.
