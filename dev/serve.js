// Local test server for this PC only. Not part of the TV app.
const http = require('http'), fs = require('fs'), path = require('path');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const files = ['index.html', 'style.css', 'tv.js', 'main.js', 'icon.png', 'fonts/Geist-Variable.woff2', 'fonts/Inter-Preview.woff2'];
const server = http.createServer((req, res) => {
  const name = req.url.split('?')[0].slice(1) || 'index.html';
  if (!files.includes(name) && !/^art\/[\w-]+\.(png|webp)$/.test(name)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(name)], 'Cache-Control': 'no-store' });
  fs.createReadStream(path.join(__dirname, '..', name)).pipe(res);
}).listen(Number(process.env.PORT || 8137), '127.0.0.1', () => console.log('http://localhost:' + server.address().port));
