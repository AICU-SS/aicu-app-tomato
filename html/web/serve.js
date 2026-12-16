// web/serve.js — 零依赖静态服务器（Node 原生 http）
//
// 用法：node web/serve.js [port]   （默认 8080）
// 服务目录：web/（index.html 为默认页）；/apps/* 从上一级 html/ 取
//   为什么：用户 App 的 manifest.json / page.html 在 web/ 之外（apps/user/），
//   而浏览器在 file:// 下被 CORS 拦住读不到 JSON——所以必须走 http。
//   只额外放开 /apps/ 一个前缀，其余仍限 web/，防穿越判据对各自的根分别检查。
// 用途：Web 本地测试台——浏览器驱动 core/ 中立内核跑 M0–M3 全流程 + App 宿主。

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const WEB_ROOT = __dirname;
const HTML_ROOT = path.join(__dirname, '..');
const EXTRA_PREFIXES = ['/apps/'];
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
  const base = EXTRA_PREFIXES.some((p) => urlPath.startsWith(p)) ? HTML_ROOT : WEB_ROOT;
  const file = path.normalize(path.join(base, urlPath));
  if (!file.startsWith(base + path.sep)) {  // 防目录穿越（对齐 base + 分隔符，避免同前缀兄弟目录漏网）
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
