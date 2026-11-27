// Electron: serve a pasta por um mini servidor local (o .glb não carrega via file://)
const { app, BrowserWindow } = require('electron');
const http = require('http'), fs = require('fs'), path = require('path');
const types = { '.html':'text/html', '.js':'text/javascript', '.glb':'model/gltf-binary', '.json':'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(__dirname, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  fs.readFile(p, (e, d) => { if (e){ res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});
app.whenReady().then(() => server.listen(0, '127.0.0.1', () => {
  const win = new BrowserWindow({ width:1280, height:720, autoHideMenuBar:true });
  win.loadURL('http://127.0.0.1:' + server.address().port);
}));
app.on('window-all-closed', () => app.quit());
