// pc/proc-worker.js — AICU-SS 番茄灯 PC 侧 · 每逻辑 proc 一个封印子进程（M8 S-B）
//
// 由 pc/proc-daemon.js 经 child_process.spawn 拉起：
//     node proc-worker.js <procId> <storePath>
// 职责：经 IPC 收 daemon 转发的「已归一化封套」→ 进本 proc 独立见证链（文件存储）
//       → 回传封印条目给 daemon。崩溃由 daemon 监测并指数退避重启；
//       本进程只管「收一封、封一枚、回一枚」，不翻译、不路由。
//
// 这是「PC 侧 proc 进程形式」的真实落地：ps / 任务管理器可见真 OS 进程，显式 os_pid。

'use strict';

const fs = require('fs');
const path = require('path');
const { createWitnessStore } = require('../core/witness-store');
const { getProc } = require('../core/proc-model');

const procId = process.argv[2];
const storePath = process.argv[3];

if (!procId || !storePath) {
  process.stderr.write('proc-worker: 用法 node proc-worker.js <procId> <storePath>\n');
  process.exit(2);
}

// 白名单防御：未知 proc_id 直接退出（注册表权威，禁静默编辑）
let meta;
try {
  meta = getProc(procId);
} catch (e) {
  process.stderr.write('proc-worker: ' + e.message + '\n');
  process.exit(2);
}

function fileStorage(p) {
  return {
    getItem() {
      try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; }
    },
    setItem(_k, v) {
      try {
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, v, 'utf8');
      } catch (e) { /* 落盘失败仅记日志，不自杀 */ }
    }
  };
}

const store = createWitnessStore({ storage: fileStorage(storePath) });

process.stderr.write('proc-worker ' + procId + ' os_pid=' + process.pid +
  ' kind=' + meta.kind + ' ready store=' + storePath + '\n');

process.on('message', (env) => {
  if (!env || env.proc_id !== procId) {
    process.stderr.write('proc-worker ' + procId + ' 丢弃非本 proc 封套: ' +
      (env && env.proc_id) + '\n');
    return;
  }
  const sealed = store.seal(env);   // 独立见证链（复用 core/witness-store）
  if (process.send) process.send({ type: 'sealed', procId: procId, entry: sealed });
});

process.on('disconnect', () => process.exit(0));
