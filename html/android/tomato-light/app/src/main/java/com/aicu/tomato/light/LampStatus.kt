package com.aicu.tomato.light

/**
 * 手机侧灯控链路的可见状态（纯数据，无网络依赖，main 源集共享给两个 flavor）。
 *
 * 三态语义（对齐 14 档 §3 能力协商 + §5 降级表）：
 *  - LOCAL_ONLY：灯不在线 / 能力表没有 set_mode / 演示版 —— 只本地计时，不控灯；
 *  - LINKED：协商通过、最近一次发送成功 —— 手机在控灯；
 *  - OFFLINE：曾经连上但超时 / 5xx —— 本地计时照走，60s 后自动重试。
 *
 * UI 只用一个小点表达这三态，绝不弹错、绝不打断计时。
 */
enum class LampState { LOCAL_ONLY, LINKED, OFFLINE }

/**
 * @param state      三态之一
 * @param detail     设置页里的一行说明（如 "192.168.1.7"、"仅计时"、"离线 · 60s 后重试"）
 * @param reason     最近一次失败原因，只进诊断日志，不进 UI
 */
data class LampStatus(
    val state: LampState = LampState.LOCAL_ONLY,
    val detail: String = "仅计时",
    val reason: String = ""
)

/**
 * 灯控端口：OverlayService 只依赖这个接口，不认识 HTTP。
 * 实现放各自 flavor 源集（hw = 真 HTTP / mvp = no-op），互不 import。
 *
 * 纪律（14 档 §6）：
 *  1. 端口层不碰 UI，异常一律内部吞掉转成 OFFLINE，绝不把 HTTP 错误抛进绘制循环；
 *  2. 不进 OverlayService 的 100ms tick，网络在独立线程；
 *  3. 降级即原状：任何通道挂掉都回到"完全离线自持"。
 */
interface LightPort {
    /** 当前状态，任何线程可读（实现保证原子/volatile） */
    val status: LampStatus

    /** 状态变化回调（实现保证在主线程投递），OverlayService 用它刷小点，不轮询 */
    fun setListener(cb: (LampStatus) -> Unit)

    /** 用当前状态机的 mode/paused/剩余秒数发一条 SET_MODE；实现内部做限流与幂等 */
    fun sendMode(mode: Int, paused: Boolean, durationSec: Int)

    /** 改变灯地址并立即重新协商；空串 = 不控灯 */
    fun setEndpoint(host: String)

    /** 读取已保存的灯地址（仅设置页回填用） */
    fun getEndpoint(): String

    /** 服务销毁时释放线程资源 */
    fun close()
}
