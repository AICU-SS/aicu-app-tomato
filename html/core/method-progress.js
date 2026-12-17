// core/method-progress.js — 番茄工作法母体 · 任务 / 番茄会话 / 查询 / 甘特数据（P6，H37 §5②③）
//
// 定位：计划与进度的唯一数据源。任务、番茄会话（含暂停区间、中断记录）都只在这里落一份；
// 查询与甘特图**读同一份数据**，不另建独立进度源（H37 §5③ 硬要求）。
//
// 会话状态：running → paused ⇄ running → completed | interrupted | abandoned | skipped
//   完成（completed）只能由母体状态机判定后传进来；本模块不自己判断「算不算完成」。

'use strict';

function cloneSession(s) {
  return {
    id: s.id,
    taskId: s.taskId,
    plannedMs: s.plannedMs,
    startedAt: s.startedAt,
    endedAt: s.endedAt,
    actualMs: s.actualMs,
    pauses: s.pauses.map(p => ({ from: p.from, to: p.to })),
    interruptions: s.interruptions.map(i => Object.assign({}, i)),
    status: s.status
  };
}

function sessionOverlaps(s, from, to, now) {
  const end = s.endedAt === null ? now() : s.endedAt;
  if (from !== undefined && end < from) return false;
  if (to !== undefined && s.startedAt > to) return false;
  return true;
}

// ===== 任务 + 番茄会话 =====

function createProgressStore(opts) {
  const o = opts || {};
  const nowFn = o.now || (() => Date.now());
  const tasks = [];
  const sessions = [];
  let taskSeq = 0;
  let sessionSeq = 0;
  let currentSession = null;

  function findTask(id) { return tasks.find(t => t.id === id) || null; }
  function findSession(id) { return sessions.find(s => s.id === id) || null; }

  // ----- 任务 -----

  function addTask(spec) {
    const s = spec || {};
    const title = typeof s.title === 'string' && s.title ? s.title : '未命名任务';
    const planned = Number.isFinite(Number(s.plannedTomatoes)) && Number(s.plannedTomatoes) >= 0
      ? Math.floor(Number(s.plannedTomatoes)) : 1;
    taskSeq += 1;
    const task = {
      id: s.id || ('task-' + taskSeq),
      title: title,
      plannedTomatoes: planned,
      estimatedMs: Number.isFinite(Number(s.estimatedMs)) && Number(s.estimatedMs) >= 0 ? Number(s.estimatedMs) : 0,
      createdAt: s.createdAt === undefined ? nowFn() : s.createdAt,
      status: s.status || 'todo'   // todo | done
    };
    tasks.push(task);
    return Object.assign({}, task);
  }

  function updateTask(id, patch) {
    const t = findTask(id);
    if (!t) return { ok: false, error: 'NOT_FOUND' };
    const p = patch || {};
    if (typeof p.title === 'string' && p.title) t.title = p.title;
    if (p.plannedTomatoes !== undefined && Number(p.plannedTomatoes) >= 0) t.plannedTomatoes = Math.floor(Number(p.plannedTomatoes));
    if (p.estimatedMs !== undefined && Number(p.estimatedMs) >= 0) t.estimatedMs = Number(p.estimatedMs);
    if (p.status === 'todo' || p.status === 'done') t.status = p.status;
    return { ok: true, task: Object.assign({}, t) };
  }

  function taskProgress(taskId) {
    const t = findTask(taskId);
    if (!t) return null;
    const mine = sessions.filter(s => s.taskId === taskId);
    const completedTomatoes = mine.filter(s => s.status === 'completed').length;
    let actualMs = 0;
    for (const s of mine) actualMs += (s.actualMs || 0);
    const plannedTomatoes = t.plannedTomatoes;
    return {
      taskId: t.id,
      title: t.title,
      status: t.status,
      plannedTomatoes: plannedTomatoes,
      completedTomatoes: completedTomatoes,
      remainingTomatoes: plannedTomatoes > 0 ? Math.max(0, plannedTomatoes - completedTomatoes) : null,
      progress: plannedTomatoes > 0 ? Math.min(1, completedTomatoes / plannedTomatoes) : null,
      actualMs: actualMs,
      estimatedMs: t.estimatedMs
    };
  }

  // listTasks(filter) — filter: { taskId?, status?, from?, to? }；附带从会话派生的进度
  function listTasks(filter) {
    const f = filter || {};
    return tasks
      .filter(t => {
        if (f.taskId !== undefined && t.id !== f.taskId) return false;
        if (f.status !== undefined && t.status !== f.status) return false;
        if (f.from !== undefined && t.createdAt < f.from) return false;
        if (f.to !== undefined && t.createdAt > f.to) return false;
        return true;
      })
      .map(t => Object.assign({}, t, taskProgress(t.id)));
  }

  // ----- 番茄会话 -----

  // startSession({ id?, taskId, plannedMs, at? }) → 会话对象
  function startSession(spec) {
    const s = spec || {};
    if (currentSession) throw new Error('method-progress: 已有进行中的番茄会话: ' + currentSession.id);
    sessionSeq += 1;
    const at = s.at === undefined ? nowFn() : s.at;
    const sess = {
      id: s.id || ('pomo-' + sessionSeq),
      taskId: s.taskId || null,
      plannedMs: s.plannedMs === undefined ? 0 : s.plannedMs,
      startedAt: at,
      endedAt: null,
      actualMs: 0,
      pauses: [],
      interruptions: [],
      status: 'running'
    };
    sessions.push(sess);
    currentSession = sess;
    return cloneSession(sess);
  }

  // pauseSession(at?) — running → paused
  function pauseSession(at) {
    if (!currentSession) return { ok: false, error: 'NO_SESSION' };
    if (currentSession.status !== 'running') return { ok: false, error: 'NOT_RUNNING' };
    const t = at === undefined ? nowFn() : at;
    currentSession.pauses.push({ from: t, to: null });
    currentSession.status = 'paused';
    return { ok: true, session: cloneSession(currentSession) };
  }

  // resumeSession(at?) — paused → running
  function resumeSession(at) {
    if (!currentSession) return { ok: false, error: 'NO_SESSION' };
    if (currentSession.status !== 'paused') return { ok: false, error: 'NOT_PAUSED' };
    const t = at === undefined ? nowFn() : at;
    const last = currentSession.pauses[currentSession.pauses.length - 1];
    if (last && last.to === null) last.to = t;
    currentSession.status = 'running';
    return { ok: true, session: cloneSession(currentSession) };
  }

  // recordInterruption({ at?, kind, source?, durationMs?, note? })
  function recordInterruption(evt) {
    if (!currentSession) return { ok: false, error: 'NO_SESSION' };
    const e = evt || {};
    const at = e.at === undefined ? nowFn() : e.at;
    const rec = {
      at: at,
      kind: e.kind || 'interruption',
      source: e.source || null,
      durationMs: e.durationMs === undefined ? 0 : e.durationMs,
      note: e.note || ''
    };
    currentSession.interruptions.push(rec);
    return { ok: true, interruption: Object.assign({}, rec) };
  }

  function pausedTotalMs(sess, at) {
    let total = 0;
    for (const p of sess.pauses) {
      const end = p.to === null ? at : p.to;
      total += Math.max(0, end - p.from);
    }
    return total;
  }

  // closeSession({ at?, status? }) — status: completed | skipped | interrupted | abandoned
  function closeSession(spec) {
    const s = spec || {};
    if (!currentSession) return { ok: false, error: 'NO_SESSION' };
    const at = s.at === undefined ? nowFn() : s.at;
    const sess = currentSession;
    if (sess.status === 'paused') {
      const last = sess.pauses[sess.pauses.length - 1];
      if (last && last.to === null) last.to = at;
    }
    const pausedMs = pausedTotalMs(sess, at);
    sess.endedAt = at;
    sess.actualMs = Math.max(0, at - sess.startedAt - pausedMs);
    sess.status = s.status || 'completed';
    currentSession = null;
    return { ok: true, session: cloneSession(sess) };
  }

  function current() {
    return currentSession ? cloneSession(currentSession) : null;
  }

  // listSessions(filter) — filter: { taskId?, sessionId?, status?, from?, to? }
  //   from/to 用区间重叠判定（跨零点的会话不会被漏掉）
  function listSessions(filter) {
    const f = filter || {};
    return sessions
      .filter(s => {
        if (f.sessionId !== undefined && s.id !== f.sessionId) return false;
        if (f.taskId !== undefined && s.taskId !== f.taskId) return false;
        if (f.status !== undefined && s.status !== f.status) return false;
        return sessionOverlaps(s, f.from, f.to, nowFn);
      })
      .sort((a, b) => a.startedAt - b.startedAt)
      .map(cloneSession);
  }

  function getSession(id) {
    const s = findSession(id);
    return s ? cloneSession(s) : null;
  }

  // ===== 宿主持久化：导出 / 恢复任务、会话与当前指针（纯数据）=====

  function exportState() {
    return {
      version: 1,
      taskSeq: taskSeq,
      sessionSeq: sessionSeq,
      currentSessionId: currentSession ? currentSession.id : null,
      tasks: tasks.map(t => Object.assign({}, t)),
      sessions: sessions.map(cloneSession)
    };
  }

  function importState(snap) {
    if (!snap || typeof snap !== 'object') return { ok: false, error: 'BAD_STATE' };
    if (!Array.isArray(snap.tasks) || !Array.isArray(snap.sessions)) {
      return { ok: false, error: 'BAD_COLLECTIONS' };
    }
    const nextTasks = [];
    const nextSessions = [];
    for (const t of snap.tasks) {
      if (!t || typeof t !== 'object' || typeof t.id !== 'string') return { ok: false, error: 'BAD_TASK' };
      nextTasks.push(Object.assign({}, t));
    }
    for (const s of snap.sessions) {
      if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !Array.isArray(s.pauses) || !Array.isArray(s.interruptions)) {
        return { ok: false, error: 'BAD_SESSION' };
      }
      nextSessions.push({
        id: s.id,
        taskId: s.taskId === undefined ? null : s.taskId,
        plannedMs: s.plannedMs === undefined ? 0 : s.plannedMs,
        startedAt: s.startedAt,
        endedAt: s.endedAt === undefined ? null : s.endedAt,
        actualMs: s.actualMs === undefined ? 0 : s.actualMs,
        pauses: s.pauses.map(p => ({ from: p.from, to: p.to === undefined ? null : p.to })),
        interruptions: s.interruptions.map(i => Object.assign({}, i)),
        status: s.status || 'completed'
      });
    }
    const currentId = snap.currentSessionId === undefined ? null : snap.currentSessionId;
    let nextCurrent = null;
    if (currentId !== null) {
      nextCurrent = nextSessions.find(s => s.id === currentId) || null;
      if (!nextCurrent) return { ok: false, error: 'BAD_CURRENT_SESSION' };
    }
    tasks.length = 0; for (const t of nextTasks) tasks.push(t);
    sessions.length = 0; for (const s of nextSessions) sessions.push(s);
    taskSeq = Number.isFinite(Number(snap.taskSeq)) ? Number(snap.taskSeq) : nextTasks.length;
    sessionSeq = Number.isFinite(Number(snap.sessionSeq)) ? Number(snap.sessionSeq) : nextSessions.length;
    currentSession = nextCurrent;
    return { ok: true };
  }

  return {
    addTask: addTask,
    updateTask: updateTask,
    taskProgress: taskProgress,
    listTasks: listTasks,
    startSession: startSession,
    pauseSession: pauseSession,
    resumeSession: resumeSession,
    recordInterruption: recordInterruption,
    closeSession: closeSession,
    current: current,
    listSessions: listSessions,
    getSession: getSession,
    exportState: exportState,
    importState: importState
  };
}

// ===== 甘特数据（只读 store，不另建数据） =====

// buildGantt(store, filter) → { range: { from, to }, rows: [{ taskId, title, ... , bars: [...] }] }
//   filter: { taskId?, from?, to? }
function buildGantt(store, filter) {
  const f = filter || {};
  const tasks = store.listTasks(f.taskId !== undefined ? { taskId: f.taskId } : {});
  const sessions = store.listSessions({
    taskId: f.taskId,
    from: f.from,
    to: f.to
  });

  let minStart = null;
  let maxEnd = null;
  function note(ts) {
    if (ts === null || ts === undefined) return;
    if (minStart === null || ts < minStart) minStart = ts;
    if (maxEnd === null || ts > maxEnd) maxEnd = ts;
  }

  const byTask = {};
  for (const s of sessions) {
    if (!byTask[s.taskId]) byTask[s.taskId] = [];
    const pauses = s.pauses.map(p => ({ from: p.from, to: p.to }));
    let pausedMs = 0;
    for (const p of s.pauses) {
      if (p.from !== null && p.to !== null) pausedMs += Math.max(0, p.to - p.from);
    }
    byTask[s.taskId].push({
      sessionId: s.id,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      actualMs: s.actualMs,
      pausedMs: pausedMs,
      plannedMs: s.plannedMs,
      status: s.status,
      pauses: pauses,
      interruptions: s.interruptions.map(i => Object.assign({}, i))
    });
    note(s.startedAt);
    if (s.endedAt !== null) note(s.endedAt);
  }

  const rows = tasks.map(t => {
    const bars = (byTask[t.id] || []).sort((a, b) => a.startedAt - b.startedAt);
    let actualMs = 0;
    for (const b of bars) actualMs += b.actualMs;
    return {
      taskId: t.id,
      title: t.title,
      status: t.status,
      plannedTomatoes: t.plannedTomatoes,
      completedTomatoes: t.completedTomatoes,
      actualMs: actualMs,
      bars: bars
    };
  });

  return {
    range: {
      from: f.from !== undefined ? f.from : minStart,
      to: f.to !== undefined ? f.to : maxEnd
    },
    rows: rows
  };
}

// ProgressViewPort 适配器：把 store 包成端口契约（queryTasks / querySessions / buildGantt）
function createProgressView(store) {
  return {
    queryTasks: (filter) => store.listTasks(filter),
    querySessions: (filter) => store.listSessions(filter),
    buildGantt: (filter) => buildGantt(store, filter)
  };
}

module.exports = {
  createProgressStore,
  buildGantt,
  createProgressView
};