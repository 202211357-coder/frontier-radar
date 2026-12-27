// Serve the fixed regression fixture, never the collector's changing data.json.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const site = path.resolve(__dirname, '../site');
const types = {
  '.json':'application/json', '.js':'text/javascript', '.css':'text/css',
  '.html':'text/html', '.svg':'image/svg+xml', '.webp':'image/webp'
};
const allowed = new Set(['data.json']);
for (const file of fs.readdirSync(path.join(site,'prism'), {withFileTypes:true})) {
  if (file.isFile() && Object.hasOwn(types,path.extname(file.name))) allowed.add('prism/' + file.name);
}
const server = http.createServer((req,res) => {
  let file = req.url.split('?')[0].slice(1);
  if (file === 'prism/') file += 'index.html';
  if (!allowed.has(file) || req.method !== 'GET') return res.writeHead(404).end();
  res.setHeader('Content-Type', types[path.extname(file)]);
  const source = file === 'data.json' ? path.join(__dirname,'prism-fixture.json') : path.join(site,file);
  res.end(fs.readFileSync(source));
});
server.listen(0,'127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + server.address().port + '/prism/';
  const child = spawn(process.execPath, ['--test','prism-ui.cjs','prism-security.cjs'], {
    cwd:__dirname, stdio:'inherit', env:{...process.env, PRISM_BROWSER_CHANNEL:'chrome', PRISM_PREVIEW_URL:url}
  });
  child.on('close', code => {
    process.exitCode = code ?? 1;
    server.close();
  });
});
