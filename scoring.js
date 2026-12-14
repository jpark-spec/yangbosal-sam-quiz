// 채점과 순위
//
// - 정답이면 그 문제의 배점(기본 1점)을 받습니다.
// - 주관식(숫자)은 진행자가 찍은 숫자와 똑같아야 정답입니다.
//   진행자는 참가자 목록에서 한 사람씩 정답을 인정하거나 취소할 수 있어요.
// - 순위: 점수 높은 순 → 동점이면 주관식 답이 정답에 가까운 순(차이의 합)
//         → 그래도 같으면 맞힌 문제를 빨리 낸 순(걸린 시간의 합)

export function isRight(type, v, key) {
  if (v == null || key == null) return false;
  if (type === 'num') {
    const a = Number(v); const b = Number(key);
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-9;
  }
  return String(v) === String(key);
}

// 한 문제의 정답자 목록을 만듭니다. { pid: true }
export function markCorrect(type, answers, key) {
  const out = {};
  for (const [pid, a] of Object.entries(answers || {})) if (isRight(type, a?.v, key)) out[pid] = true;
  return out;
}

export function scores(players, results) {
  const s = {};
  for (const id of Object.keys(players || {})) s[id] = 0;
  for (const r of Object.values(results || {})) {
    for (const id of Object.keys(r?.correct || {})) if (id in s) s[id] += Number(r.points) || 1;
  }
  return s;
}

// answers: { qKey: { pid: {v, t} } } (진행자만 읽을 수 있어요)
export function ranking(players, results, answers) {
  const sc = scores(players, results);
  const rows = Object.entries(players || {}).map(([id, p]) => {
    let diff = 0; let time = 0; let nCorrect = 0; let numAnswered = 0; let numQs = 0;
    for (const [qk, r] of Object.entries(results || {})) {
      const a = answers?.[qk]?.[id];
      if (r.type === 'num') {
        numQs++;
        if (a && Number.isFinite(Number(a.v))) { diff += Math.abs(Number(a.v) - Number(r.key)); numAnswered++; } else diff += 1e6;
      }
      if (r.correct?.[id]) {
        nCorrect++;
        if (a?.t && r.openedAt) time += Math.max(0, a.t - r.openedAt);
      }
    }
    return { id, name: p.name, joined: !!p.uid, score: sc[id] || 0, nCorrect, diff: numQs ? diff : 0, time };
  }).filter((r) => r.joined);
  rows.sort((a, b) => b.score - a.score || a.diff - b.diff || a.time - b.time || a.name.localeCompare(b.name, 'ko'));
  let prev = null;
  rows.forEach((r, i) => {
    const same = prev && prev.score === r.score && prev.diff === r.diff && prev.time === r.time;
    r.rank = same ? prev.rank : i + 1;
    prev = r;
  });
  return rows;
}
