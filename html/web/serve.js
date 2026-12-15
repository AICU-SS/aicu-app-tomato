// web/serve.js — 零依赖静态服务器（Node 原生 http）
//
// 用法：node web/serve.js [port]   （默认 8080）
// 服务目录：web/（index.html 为默认页）
// 用途：Web 本地测试台——浏览器驱动 core/ 中立内核跑 M0–M3 全流程。

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = parseInt(process.argv[2] || process.env.PORT || '8080', 10);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

http.createServer((req, res) => {
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  const file = path.normalize(path.join(ROOT, urlPath));
  if (!file.startsWith(ROOT)) {           // 防目录穿越
    res.writeHead(403); res.end('forbidden'); return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      if (urlPath === '/core.bundle.js') {
        res.writeHead(404, { 'Content-Type': MIME['.js'] });
        res.end('// 404: web/core.bundle.js 尚未生成——先运行: node web/build.js');
        return;
      }
      res.writeHead(404); res.end('not found'); return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => {
  console.log('web 测试台: http://127.0.0.1:' + PORT + '/  (Ctrl-C 停止)');
});
