// tests/run_all.js — 全部测试套件汇总运行（零依赖，node 直接跑）
//
// ⚠️ 2026-12-14 降级为 HTML 本地调试：test_focus.js + test_web_glue.js (W3/W4) 引用微信 pages/，
//    已归档到 _archive/wechat-miniprogram/tests/。run_all.js 只跑 core/ 中立模块回归。
//
// 用法：node tests/run_all.js            跑全部
//       node tests/run_all.js --table    额外吐一张 markdown 断言表（贴进 02-模拟器说明书，别手抄）
// 套件：
//   test_schema.js      M0 骨架：schema / SessionModel / runtime / 中立性 / abort（含 S7b/S9）
//   test_attribution.js M1 本地归因：档案聚合 / 模拟源双模式 / 端到端（8 项）
//   test_output.js      M2 产出关联：锚点 / todolist / markOutput 三目标（8 项）
//   test_efficiency.js  M3 本地 ABC：聚合 / 分档边界 / 薄弱点 / 云兼容（8 项）
//   test_web_glue.js    外壳层回归（W3/W4 已归档）：Core 导出键对拍 / DOM 垫片全流程
//   test_cloud.js       M4 联网对比：对比池契约 / 离线 mock / 断网缓存 / 联网对账（7 项）
//   test_ble_source.js  M5 接 C6：蓝牙事件源 / 帧解码契约 / 双通道切换回落 mock（7 项）
//   test_cognition.js   M6 认知分级：端侧 vs 云升级接口统一 / 离线优先（7 项）
//   test_sensor_flow.js M7 传感器通讯层：三端(小程序/PC/ESP32)模拟流程 + 契约防御（8 项）
//   test_witness_store.js S1 见证链落档：封印链/篡改检测/bootstrap 重载/reset/markOutput 链尾重写（6 项）
//   test_proc_model.js  M8 S-A proc 契约层：注册表/封套归一化/派生/生命周期/at 预约/双消费对拍（41 项）
//   test_proc_daemon.js M8 S-B PC 守护：进程组/独立封印/双流水线对拍/崩溃重启/无泄漏/transport 可插拔/SSE（40 项）
//   test_write_arbiter.js W 写权仲裁：单写者/租约过期/CAS by seq/HTTP 协商通道（33 项）
//   test_light.js       灯曲线求值：感知亮度 / 占空比 / 命令（31 项）
//   test_light_mixer.js 优先级合流：多源意图叠加（25 项）
//   test_sensor_record.js 传感器记录：原始值永久留档 / 采样窗口（28 项）
//   test_sample_arbiter.js 采样仲裁：1 Hz 上限，多读者不各自触发（9 项）
//   test_palette.js     色板与色盲模式：role→hex（16 项）
//   test_app_manifest.js S2 自制 App 闸门：manifest 校验/capability/页面协议/覆盖层（24 项，CUSTOM-SPEC §19）
//   test_handoff.js     S3 双灯无缝接续：幂等/epoch 围栏/remaining 重锚/TTL/扇出同步（23 项，decision 05）
//   test_dual_control.js S4 双开双控：目标状态语义/禁 toggle/CAS/回显过滤/离线合并/断电恢复/一键静音/第三控制点（36 项，decision 05 §11–§17）
//   test_broadcast.js   S5 家人群广播：四档/键是 session/户内一句话聚合/5分钟向上量化/跨档才发/脱敏/未知不等于空闲（35 项，decision 06+07）
//   test_app_host.js    S7 App 宿主：装载/原子替换/单写者仲裁/宿主中断/页面协议限流/回滚/占空比（28 项，CUSTOM-SPEC §12–§18）
//   test_err_channel.js S8 错误目录与通道：三档/入口条件/I1不丢I2不重I3不乱序/背压/下行不解除保护（31 项，B38 + decision 08）
//   test_config_layers.js   S12 覆盖层：编辑闸门/diff 可表达/更严者合流/编辑日志（20 项，§16）
//   test_idle_window.js S13 空闲窗口：静默段识别/借位不推迟主 App/借不到就给时刻（11 项，§14）
//   test_daylight.js    S14 环境光包络：日出日落/天气系数/降级显式/上限+色温（15 项，§23）
//   test_config_snapshot.js S12 配置留痕：先封印后生效/hash 链/重放/容量（16 项，§16 判定 2）
//   test_app_trust.js   S9 信任根：包字节确定/真 ECDSA 验签/两级信任合成/红档联动（20 项，§14.2 + §21）
//   test_pairing.js     S6 设备标签：8段量化/亮度曲线/循环调档/霍尔一次性凭证/户内扁平控制（25 项，decision 07）
//   test_knob.js        S15 旋钮档位表：表空=连续/表满吸附/滞回不抖/离散拒连续/租期回落/宿主接入（30 项，decision 10）
//   test_mock_bus.js    协议级 mock 总线：下行指令契约 / 封印哈希链 / 在线推送 vs 断网留存 / 对账与调试开关（21 项）
//   test_method_core.js 番茄工作法母体 P1–P9：状态机/端口/模拟子体/编排/记录/进度甘特/回执链/对账/专注力（19 项）
//   test_method_host.js 番茄工作法母体 P10 宿主接口：状态导出恢复/持久化/计时驱动/驱动接入全流程（5 项）
//   test_method_static.js 番茄工作法母体分层与中立性：八模块导出/中立性/硬件词下沉边界适配器/构建与套件登记/可跳出闭包（6 项）
//   test_method_platform.js 番茄工作法母体平台层：标准接入接口/扩展开发接口/PC 局域网宿主/SSE/持久化/轻客户端（5 项）

'use strict';

const path = require('path');
const { execFileSync } = require('child_process');

const node = process.execPath;
const suites = [
  'test_schema.js',
  'test_attribution.js',
  'test_output.js',
  'test_efficiency.js',
  'test_web_glue.js',
  'test_cloud.js',
  'test_ble_source.js',
  'test_cognition.js',
  'test_sensor_flow.js',
  'test_witness_store.js',
  'test_proc_model.js',
  'test_proc_daemon.js',
  'test_write_arbiter.js',
  'test_light.js',
  'test_light_mixer.js',
  'test_sensor_record.js',
  'test_sample_arbiter.js',
  'test_palette.js',
  'test_app_manifest.js',
  'test_handoff.js',
  'test_dual_control.js',
  'test_broadcast.js',
  'test_pairing.js',
  'test_app_host.js',
  'test_err_channel.js',
  'test_app_trust.js',
  'test_config_layers.js',
  'test_config_snapshot.js',
  'test_idle_window.js',
  'test_daylight.js',
  'test_knob.js',
  'test_mock_bus.js',
  'test_method_core.js',
  'test_method_host.js',
  'test_method_static.js',
  'test_method_platform.js'
];

// 套件注释里带着「测什么」，用它自动生成文档表格——
// 手抄的逐套件数字必然过时：上一版表写着 179，改了两轮就变成 562，再改就是 598。
const DESC = {};
{
  const src = require('fs').readFileSync(__filename, 'utf8');
  const re = /^\/\/\s+(test_[a-z_]+\.js)\s+(.+)$/gm;
  let m;
  while ((m = re.exec(src))) {
    DESC[m[1]] = m[2].replace(/（[^）]*）\s*$/, '').trim();
  }
}

let totalPass = 0;
let totalFail = 0;
const failed = [];
const counts = {};

for (const s of suites) {
  const file = path.join(__dirname, s);
  let out = '';
  let code = 0;
  try {
    out = execFileSync(node, [file], { encoding: 'utf8' });
  } catch (e) {
    out = (e.stdout || '') + (e.stderr || '');
    code = e.status || 1;
  }
  const m = out.match(/# pass (\d+) \/ (\d+)/);
  const p = m ? parseInt(m[1], 10) : 0;
  const n = m ? parseInt(m[2], 10) : 0;
  counts[s] = p;
  totalPass += p;
  totalFail += n - p;
  console.log(`== ${s}: ${p}/${n} ${code === 0 ? 'ok' : 'FAIL'}`);
  if (code !== 0) {
    failed.push(s);
    console.log(out.split('\n').filter(l => l.startsWith('not ok')).map(l => '  ' + l).join('\n'));
  }
}

if (process.argv.includes('--table')) {
  console.log('');
  console.log('| 套件 | 断言 | 测什么 |');
  console.log('|---|---|---|');
  for (const s of suites) {
    console.log('| ' + s + ' | ' + (counts[s] || 0) + ' | ' + (DESC[s] || '') + ' |');
  }
}

console.log(`\n# 总计 pass ${totalPass} / ${totalPass + totalFail}`);
if (failed.length > 0) {
  console.log('# 失败套件: ' + failed.join(', '));
  process.exit(1);
}
console.log('# 全绿');
