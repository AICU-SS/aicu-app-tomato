#!/usr/bin/env node
// tools/check-app.js — 自制 App 离线校验（零依赖）
//
// 用法：node tools/check-app.js apps/user/<你的>        校验一个包目录
//       node tools/check-app.js apps/user/<你的>/manifest.json
//
// 依据：apps/CUSTOM-SPEC.md §17 步骤 3（导入改造台之前先本地校验）
// 退出码：0 通过 / 1 有错误 / 2 用法错

'use strict';

const fs = require('fs');
const path = require('path');
const A = require(path.join(__dirname, '..', 'core', 'app-manifest'));

function usage() {
  console.log('用法: node tools/check-app.js <包目录 | manifest.json>');
}

const target = process.argv[2];
if (!target) { usage(); process.exit(2); }

const file = fs.existsSync(target) && fs.statSync(target).isDirectory()
  ? path.join(target, 'manifest.json')
  : target;

if (!fs.existsSync(file)) {
  console.error('✗ 找不到 ' + file);
  process.exit(2);
}

let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (e) {
  console.error('✗ manifest 不是合法 JSON：' + e.message);
  console.error('  提示：JSON 不允许注释和尾逗号。');
  process.exit(1);
}

const res = A.validate(manifest);

console.log('包：' + path.relative(process.cwd(), path.dirname(file)) || '.');
console.log('id：' + (manifest.id || '（缺）') + '   kind：' + (manifest.kind || '（缺）') +
  '   ABI：' + manifest.schemaVersion + '/' + A.ABI);

// 入口文件存在性：这是唯一需要读磁盘的检查（validator 只管形状）
if (manifest.entry && typeof manifest.entry === 'string' && A.KINDS.indexOf(manifest.kind) >= 0) {
  const entry = path.join(path.dirname(file), manifest.entry);
  if (!fs.existsSync(entry)) {
    res.errors.push({ code: A.MERR.ENTRY, path: 'entry', msg: '入口文件不存在：' + entry });
  }
}

if (res.warnings.length) {
  console.log('');
  res.warnings.forEach((w) => console.log('! ' + w.code + '  ' + w.path + '  ' + w.msg));
}

if (res.ok) {
  const caps = (manifest.capabilities || []);
  console.log('');
  console.log('✓ 通过。capability ' + (caps.length ? caps.join(', ') : '（无，纯灯 App）'));
  if (caps.indexOf('sensor.read') < 0 && caps.some((c) => c.indexOf('sensor.read.') === 0)) {
    console.log('  · 已逐类申请读取：' + caps.filter((c) => c.indexOf('sensor.read.') === 0).join(', '));
  }
  console.log('  下一步：导入改造台（预览模式只接 mock 源），点一遍 进行中/结束/中断/空闲 四态。');
  process.exit(0);
}

console.log('');
console.log('✗ 未通过，共 ' + res.errors.length + ' 条：');
res.errors.forEach((e) => console.log('  ' + e.code.padEnd(11) + ' ' + e.path + '  ' + e.msg));
console.log('');
console.log('  规则原文见 apps/CUSTOM-SPEC.md §13/§14。整份拒收，不存在"导进去一半"。');
process.exit(1);