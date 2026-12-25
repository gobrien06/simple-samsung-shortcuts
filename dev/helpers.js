// Writes one helper app per HDMI port, ready to package. Usage: node dev/helpers.js <folder>
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = process.argv[2];
if (!out) { console.error('Usage: node dev/helpers.js <folder>'); process.exit(1); }
for (const port of [1, 2, 3, 4]) {
  const dir = path.join(out, 'hdmi' + port);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.xml'), fs.readFileSync(path.join(root, 'helper', 'config.xml'), 'utf8').replace(/@PORT@/g, port));
  fs.copyFileSync(path.join(root, 'helper', 'index.html'), path.join(dir, 'index.html'));
  fs.copyFileSync(path.join(root, 'icon.png'), path.join(dir, 'icon.png'));
}
