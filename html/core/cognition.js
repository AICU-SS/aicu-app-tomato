// core/cognition.js — AICU-SS 番茄灯小程序 · 认知分级接口统一（M6 认知分级落地）
//
// 定位：M6「认知分级落地」。把"本地端侧认知（效率 ABC）"与"云升级（对比池校准带）"
// 统一到同一接口 cognition.verdict(session)：
//   - EDGE（端侧 / 离线默认）：用 efficiency.DEFAULT_LOCAL_BAND，断网本我照常（设计「先过中间」）。
//   - CLOUD（云升级）：从对比池 fetchCompare 取校准带替换本地带，接口同签名、页面不动。
// 解除 M6 阻塞：本地认知零依赖即可验证；云升级只换 band（M4 契约），无真实云也能用 mock 池测。
//
// 铁律：本文件零微信专有 API / 零网络调用（与 cloud.js 同）；真云通信在 pages/ 适配层。
//   本模块是 efficiency.assess 的**外观（facade）**：统一选 band 来源（edge / cloud），
//   verdict 形状与效率面板一致，页面/P3 不感知认知来自端侧还是云。

'use strict';

const efficiency = require('./efficiency');
const output = require('./output');
const { createCloud, CloudMode } = require('./cloud');

// 认知模式（先过中间：默认 EDGE，必要时升级 CLOUD）
const CognitionMode = Object.freeze({
  EDGE: 'edge',     // 端侧 / 离线（默认；本地 ABC 暂定带）
  CLOUD: 'cloud'    // 云升级（对比池校准带替换本地带）
});

// 构造认知实例
//   opts.mode       认知模式（默认 EDGE：先过中间、离线本我照常）
//   opts.cloud      云对比池实例（createCloud）；CLOUD 模式必填，否则降级 EDGE 并报 degraded
//   opts.anchorKey  默认锚点键（缺省从 session.output_mark 首个知识点 formatAnchor 取）
function createCognition(opts) {
  const o = opts || {};
  let mode = (o.mode === CognitionMode.CLOUD) ? CognitionMode.CLOUD : CognitionMode.EDGE;
  const cloud = o.cloud || null;

  // 锚点来源：会话知识点锚点优先，否则回退 opts.anchorKey
  function anchorOf(session) {
    if (session && session.output_mark) {
      const ks = session.output_mark.knowledge || [];
      if (ks.length > 0) return output.formatAnchor(ks[0]);
    }
    return o.anchorKey || null;
  }

  // 统一裁定入口：返回与 efficiency.assess 同形状的 verdict（grade/label/reasons/weak_points/rest_reminder）
  //   extra.band 可显式覆盖（测试/页面透传）；否则按模式选：EDGE→本地带 / CLOUD→对比池带（无则回落本地）
  function verdict(session, extra) {
    const e = extra || {};
    const stats = efficiency.anchorStats([session], anchorOf(session));

    let band = e.band || efficiency.DEFAULT_LOCAL_BAND;
    let upgraded = false;
    let degraded = false;

    if (mode === CognitionMode.CLOUD && !e.band) {
      if (cloud && typeof cloud.fetchCompare === 'function') {
        const cmp = cloud.fetchCompare(anchorOf(session));
        if (cmp && cmp.available && cmp.band) {
          band = cmp.band;       // 云校准带替换本地带（同 assess 签名）
          upgraded = true;
        } else {
          degraded = true;       // 请求云但无基准 → 离线模拟云：回落本地带
        }
      } else {
        degraded = true;         // 未注入云池 → 回落本地带
      }
    }

    const v = efficiency.assess(stats, band);
    // 附加认知元数据（不改 assess 形状；页面可忽略）
    v.cognition_mode = mode;
    v.cloud_upgraded = upgraded;
    v.cloud_degraded = degraded;
    return v;
  }

  function setMode(m) {
    if (m !== CognitionMode.EDGE && m !== CognitionMode.CLOUD) {
      throw new Error('createCognition.setMode: 非法模式 ' + m);
    }
    mode = m;
  }
  function getMode() { return mode; }

  return {
    verdict: verdict,
    setMode: setMode,
    getMode: getMode,
    _anchorOf: anchorOf
  };
}

module.exports = { CognitionMode, createCognition, createCloud, CloudMode };
