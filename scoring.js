import { teamRank } from './roster.js?v=7';
// 채점과 팀 순위
//
// - 참가자는 각자 답을 냅니다. 팀원 중 한 명이라도 맞히면 그 문제의 배점(기본 1점)이 팀에 들어가요.
//   같은 팀에서 여러 명이 맞혀도 한 문제에 한 번만 들어갑니다.
// - 주관식(숫자)은 진행자가 찍은 숫자와 똑같아야 정답이에요. 진행자가 한 사람씩 정답을 인정·취소할 수 있어요.
// - 진행자가 직접 '정답 인정'한 답은 배점과 상관없이 무조건 1점이에요. (correct[pid] === 'manual')
//   같은 팀에 자동 정답자가 있으면 원래 배점이 들어가요.
// - 팀 순위: 점수 높은 순
//   → 동점이면 주관식에서 팀원 중 가장 가까운 답의 차이가 작은 팀
//   → 그래도 같으면 맞힌 문제마다 팀에서 가장 먼저 맞힌 사람의 시간이 짧은 팀

export function isRight(type, v, key) {
  if (v == null || key == null) return false;
  if (type === 'num') {
    const a = Number(v); const b = Number(key);
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-9;
  }
  return String(v) === String(key);
}

// 한 문제의 정답자 목록 { pid: true }
export function markCorrect(type, answers, key) {
  const out = {};
  for (const [pid, a] of Object.entries(answers || {})) if (isRight(type, a?.v, key)) out[pid] = true;
  return out;
}

// 이 문제에서 득점한 팀 { tid: true }
export function scoringTeams(players, result) {
  const out = {};
  for (const pid of Object.keys(result?.correct || {})) {
    const t = players?.[pid]?.team;
    if (t) out[t] = true;
  }
  return out;
}

export const MANUAL_POINTS = 1;
export const isManual = (result, pid) => result?.correct?.[pid] === 'manual';

// 이 문제에서 팀마다 얻은 점수 { tid: 점수 }
export function teamPoints(players, result) {
  const out = {};
  for (const [pid, how] of Object.entries(result?.correct || {})) {
    const t = players?.[pid]?.team;
    if (!t || !how) continue;
    const pts = how === 'manual' ? MANUAL_POINTS : (Number(result.points) || 1);
    out[t] = Math.max(out[t] || 0, pts);
  }
  return out;
}

export function teamScores(players, results, teams) {
  const s = {};
  for (const t of Object.keys(teams || {})) s[t] = 0;
  for (const r of Object.values(results || {})) {
    for (const [t, pts] of Object.entries(teamPoints(players, r))) if (t in s) s[t] += pts;
  }
  return s;
}

// answers: { qKey: { pid: {v, t} } } (진행자만 읽을 수 있어요)
export function teamRanking(players, results, answers, teams) {
  const sc = teamScores(players, results, teams);
  const members = {};
  for (const [pid, p] of Object.entries(players || {})) (members[p.team] ||= []).push(pid);
  const rows = Object.entries(teams || {}).map(([tid, t]) => {
    const ms = members[tid] || [];
    const joined = ms.filter((pid) => players[pid].uid).length;
    let diff = 0; let time = 0; let numQs = 0;
    for (const [qk, r] of Object.entries(results || {})) {
      const ans = answers?.[qk] || {};
      if (r.type === 'num') {
        numQs++;
        const ds = ms.map((pid) => ans[pid]).filter((a) => a && Number.isFinite(Number(a.v)))
          .map((a) => Math.abs(Number(a.v) - Number(r.key)));
        diff += ds.length ? Math.min(...ds) : 1e6;
      }
      const ts = ms.filter((pid) => r.correct?.[pid] && ans[pid]?.t && r.openedAt).map((pid) => ans[pid].t - r.openedAt);
      if (ts.length) time += Math.max(0, Math.min(...ts));
    }
    return {
      id: tid, name: t.name, stem: t.stem, el: t.el, order: teamRank(t),
      score: sc[tid] || 0, joined, size: ms.length, diff: numQs ? diff : 0, time,
    };
  }).filter((r) => r.joined > 0);
  rows.sort((a, b) => b.score - a.score || a.diff - b.diff || a.time - b.time || a.order - b.order);
  let prev = null;
  rows.forEach((r, i) => {
    const same = prev && prev.score === r.score && prev.diff === r.diff && prev.time === r.time;
    r.rank = same ? prev.rank : i + 1;
    prev = r;
  });
  return rows;
}
