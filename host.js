// 진행자 화면
// 흐름: 유형 고르기 → 폰에 미리 보내기(준비) → 답 받기 시작 → 시간 끝나면 자동 마감 → 정답 찍기 → 정답자 기록
//       → (원할 때) 중간 순위 / 최종 순위 발표
import * as D from './db.js?v=6';
import { markCorrect, teamScores, teamRanking, scoringTeams, isManual, MANUAL_POINTS } from './scoring.js?v=6';
import { EL_COLOR } from './roster.js?v=6';
import {
  h, fmtAns, sortByName, MARKS, qTitle, TYPE_NAME, PLAN, DEFAULT_SECONDS,
} from './ui.js?v=6';

const $ = (s) => document.querySelector(s);
let uid = null;
let game = null;
let players = {};
let results = {};
let roster = {};
let teams = {};
let live = {};
let liveKey = null;
let unsubLive = null;
let busy = false;
let closing = false;
let keyPick = null;
let rekey = false; // 정답 다시 고르기
let draft = null;
let curSig = '';
let lastBoard = null; // 진행자용 순위 (동점 기준 포함)

const suffix = D.MOCK ? '?mock=1' : '';
$('#screenLink').href = `screen.html${suffix}`;
$('#playLink').href = `./${suffix}`;

boot();

async function boot() {
  uid = await D.connect();
  const saved = await D.read(`hosts/${uid}`).catch(() => null);
  if (!saved) showLogin();
  else start();
}

function showLogin() {
  $('#login').hidden = false;
  if (D.MOCK) $('#loginMsg').textContent = '리허설 모드 비밀번호: 1234';
  $('#loginForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await D.write({ [`hosts/${uid}`]: $('#hostKey').value });
      $('#login').hidden = true;
      start();
    } catch {
      $('#loginMsg').textContent = '비밀번호가 맞지 않아요.';
    }
  };
}

function start() {
  D.listen('game', (v) => {
    const prevQ = game?.qKey;
    game = v;
    if (game?.qKey !== prevQ) { keyPick = null; rekey = false; }
    watchLive();
    render();
  });
  D.listen('players', (v) => { players = v || {}; render(); });
  D.listen('results', (v) => { results = v || {}; render(); });
  D.listen('roster', (v) => { roster = v || {}; render(); });
  D.listen('teams', (v) => { teams = v || {}; render(); });
  setInterval(tick, 300);
  $('#resetKeep').onclick = () => resetGame(true);
  $('#resetAll').onclick = () => resetGame(false);
  $('#toLobby').onclick = () => act(() => D.write({ 'game/phase': 'lobby' }));
  $('#checkRoster').onclick = checkRoster;
  D.read('meta/version').then((v) => {
    if (v !== D.DATA_VERSION) {
      $('#warn').hidden = false;
      $('#warn').textContent = `Firebase 명단 데이터(${v || '버전 없음'})가 지금 앱(${D.DATA_VERSION})과 맞지 않아요. 새 firebase-import.json을 가져온 뒤 '전체 초기화'를 눌러 주세요.`;
    }
  }).catch(() => {});
}

// 명단·팀·접속 상태가 서로 맞는지 점검합니다.
async function checkRoster() {
  const [ver, src, tm, tc] = await Promise.all([
    D.read('meta/version').catch(() => null), D.read('roster').catch(() => null),
    D.read('teams').catch(() => null), D.read('teamClaims').catch(() => null),
  ]);
  const out = [];
  const bad = [];
  out.push(`앱 ${D.APP_VERSION} · 데이터 버전 ${ver || '없음'}${ver === D.DATA_VERSION ? ' ✓' : ' ✗'}`);
  if (ver !== D.DATA_VERSION) bad.push('데이터 버전이 달라요 → 새 firebase-import.json 가져오기');
  const r = src || {};
  const t = tm || {};
  out.push(`명단 ${Object.keys(r).length}명 · 팀 ${Object.keys(t).length}개 · 방에 등록된 사람 ${Object.keys(players).length}명`);
  const names = {};
  for (const [id, x] of Object.entries(r)) {
    if (!t[x.team]) bad.push(`${x.name}(${id})의 팀 ${x.team}이 팀 목록에 없어요`);
    (names[x.name] ||= []).push(id);
  }
  for (const [n, ids] of Object.entries(names)) if (ids.length > 1) bad.push(`같은 이름이 둘 이상: ${n} (${ids.join(', ')})`);
  for (const [id, x] of Object.entries(r)) {
    const p = players[id];
    if (!p) bad.push(`${x.name}(${id})이 방에 없어요 → 전체 초기화 필요`);
    else if (p.name !== x.name || (p.team || null) !== (x.team || null)) bad.push(`${id}: 방에는 ${p.name}/${p.team}, 명단에는 ${x.name}/${x.team} → 전체 초기화 필요`);
  }
  for (const [id, p] of Object.entries(players)) if (!r[id]) bad.push(`방에만 있는 사람: ${p.name}(${id}) → 전체 초기화 필요`);
  for (const [tid, u] of Object.entries(tc || {})) {
    const rep = Object.values(players).find((p) => p.uid === u);
    if (!rep) bad.push(`${t[tid]?.name || tid} 팀 대표 자리가 주인 없이 잡혀 있어요 (그 팀 사람이 입장하면 자동으로 넘겨받아요)`);
    else if (rep.team !== tid) bad.push(`${t[tid]?.name || tid} 팀 대표 자리를 다른 팀 ${rep.name}님이 잡고 있어요`);
  }
  out.push('');
  out.push(bad.length ? `문제 ${bad.length}개:` : '문제 없음 ✓');
  alert(out.concat(bad.map((b) => `· ${b}`)).join('\n'));
}

function watchLive() {
  const key = game?.qKey || null;
  if (key === liveKey) return;
  if (unsubLive) unsubLive();
  live = {};
  liveKey = key;
  unsubLive = key ? D.listen(`answers/${key}`, (v) => {
    live = v || {};
    const n = Object.keys(live).length;
    if (game?.phase === 'open' && game.answered !== n) D.write({ 'game/answered': n }).catch(() => {});
    render();
  }) : null;
}

async function act(fn) {
  if (busy) return;
  busy = true;
  render();
  try { await fn(); } catch (e) { console.error(e); alert(`저장하지 못했어요: ${e.message || e}`); } finally { busy = false; curSig = ''; render(); }
}

// ---------- 동작 ----------
function nextNo() {
  const done = Object.keys(results).map((k) => Number(k.slice(1))).filter(Number.isFinite);
  return Math.max(0, ...done) + 1;
}

function draftFor(no) {
  const type = PLAN[no] || 'mc';
  return { no, type, duration: DEFAULT_SECONDS[type], points: 1 };
}

function sendQ(d, startNow) {
  const qKey = `q${d.no}`;
  if (results[qKey] && !confirm(`Q${d.no}은 이미 채점했어요. 다시 내면 이 문제의 답과 채점 기록이 지워져요. 계속할까요?`)) return;
  act(async () => {
    const question = { no: d.no, type: d.type, duration: Math.max(0, Number(d.duration) || 0), points: Math.max(1, Number(d.points) || 1) };
    const u = {
      [`answers/${qKey}`]: null,
      [`results/${qKey}`]: null,
      'game/q': d.no,
      'game/qKey': qKey,
      'game/question': question,
      'game/answered': 0,
      'game/reveal': null,
      'game/board': null,
      'game/phase': startNow ? 'open' : 'ready',
      'game/openedAt': startNow ? D.ts() : null,
      'game/closesAt': startNow && question.duration > 0 ? D.now() + question.duration * 1000 : null,
    };
    await D.write(u);
    draft = null;
  });
}

function startQ() {
  const q = game?.question;
  if (!q) return;
  act(() => D.write({
    'game/phase': 'open',
    'game/openedAt': D.ts(),
    'game/closesAt': q.duration > 0 ? D.now() + q.duration * 1000 : null,
    'game/answered': 0,
  }));
}

async function closeQ() {
  await D.write({ 'game/phase': 'closed' });
}

function judgeQ() {
  const q = game?.question;
  if (!q) return;
  let key = keyPick;
  if (q.type === 'num') {
    const raw = String($('#numKey')?.value ?? '').replace(/,/g, '').trim();
    key = Number(raw);
    if (raw === '' || !Number.isFinite(key)) { alert('정답 숫자를 넣어 주세요.'); return; }
  }
  if (key == null) { alert('정답을 먼저 골라 주세요.'); return; }
  if (rekey && !confirm('정답을 바꾸면 이 문제의 정답자를 새로 계산해요. 직접 인정해 둔 정답도 다시 계산됩니다. 계속할까요?')) return;
  act(async () => {
    if (game.phase === 'open') await closeQ();
    const ans = (await D.read(`answers/${game.qKey}`)) || {};
    const correct = markCorrect(q.type, ans, key);
    const counts = {};
    if (q.type !== 'num') for (const a of Object.values(ans)) counts[a.v] = (counts[a.v] || 0) + 1;
    await D.write({
      [`results/${game.qKey}`]: {
        no: q.no, type: q.type, points: q.points || 1, key, correct, openedAt: game.openedAt || null, answered: Object.keys(ans).length,
      },
      'game/reveal': { key, counts },
      'game/phase': 'revealed',
    });
    rekey = false;
    keyPick = null;
  });
}

function toggleCorrect(id) {
  const r = results[game?.qKey];
  if (!r) return;
  const on = !!r.correct?.[id];
  act(() => D.write({ [`results/${game.qKey}/correct/${id}`]: on ? null : 'manual' })); // 직접 인정은 무조건 1점
}

function showBoard(final) {
  act(async () => {
    const ans = (await D.read('answers')) || {};
    const rows = teamRanking(players, results, ans, teams);
    lastBoard = rows;
    await D.write({
      'game/board': { final, rows: rows.map(({ id, name, stem, el, score, rank }) => ({ id, name, stem, el, score, rank })) },
      'game/phase': 'ranking',
    });
  });
}

function release(id) {
  const p = players[id];
  if (!confirm(`${p.name}님의 기기 연결을 풀까요? 이 팀의 대표 자리가 비어서, 같은 팀의 다른 사람이 새로 입장할 수 있게 됩니다.`)) return;
  const u = { [`players/${id}/uid`]: null, [`players/${id}/email`]: null };
  if (p.uid) u[`claims/${p.uid}`] = null;
  if (p.team) u[`teamClaims/${p.team}`] = null;
  act(() => D.write(u));
}

function resetGame(keepClaims) {
  const text = keepClaims
    ? '판을 초기화할까요? 모든 답과 점수가 지워져요. 접속한 폰은 그대로 유지돼요.'
    : '전체를 초기화할까요? 모든 기록과 폰 접속까지 지워져서, 모두 Google 계정으로 다시 입장해야 해요.';
  if (!confirm(text)) return;
  act(async () => {
    const src = (await D.read('roster')) || {};
    if (!Object.keys(src).length) throw new Error('Firebase에 명단(roster)이 없어요. README 1단계의 명단 가져오기를 먼저 해 주세요.');
    const pl = {};
    for (const [id, r] of Object.entries(src)) {
      pl[id] = { name: r.name, team: r.team || null };
      if (keepClaims && players[id]?.uid) pl[id].uid = players[id].uid;
    }
    const u = { players: pl, answers: null, results: null, game: { phase: 'lobby', q: 0, answered: 0 } };
    if (keepClaims) for (const id of Object.keys(pl)) if (pl[id].uid && players[id]?.email) pl[id].email = players[id].email;
    if (!keepClaims) { u.claims = null; u.teamClaims = null; }
    await D.write(u);
    draft = null;
    lastBoard = null;
  });
}

// ---------- 화면 ----------
function render() {
  const joined = Object.values(players).filter((p) => p.uid).length;
  const phaseText = {
    lobby: 'QR 대기', ready: '준비 (폰에 버튼 보냄)', open: '답 받는 중', closed: '마감 · 정답 고르기', revealed: '정답 공개', ranking: '순위 발표',
  }[game?.phase] || '준비 전';
  $('#phase').textContent = game?.q && game.phase !== 'lobby' && game.phase !== 'ranking' ? `Q${game.q} · ${phaseText}` : phaseText;
  $('#phase').className = `pill ${game?.phase || ''}`;
  const teamsIn = new Set(Object.values(players).filter((p) => p.uid).map((p) => p.team)).size;
  $('#stats').textContent = `대표 접속 ${teamsIn}/${Object.keys(teams).length}팀 · 채점한 문제 ${Object.keys(results).length}개`;
  renderLog();
  renderCurrent(joined);
  renderPlayers();
}

function renderLog() {
  const keys = Object.keys(results).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  if (!keys.length) { $('#qlist').replaceChildren(h('p', { class: 'muted' }, '채점한 문제가 여기에 쌓여요.')); return; }
  $('#qlist').replaceChildren(...keys.map((k) => {
    const r = results[k];
    const n = Object.keys(r.correct || {}).length;
    const nt = Object.keys(scoringTeams(players, r)).length;
    return h('div', { class: `qrow done${game?.qKey === k ? ' cur' : ''}` },
      h('span', { class: 'qno' }, k.toUpperCase()),
      h('span', { class: 'qinfo' },
        h('small', {}, `${TYPE_NAME[r.type]} · 정답 ${fmtAns(r, r.key)}${(r.points || 1) > 1 ? ` · ${r.points}점` : ''}`),
        h('span', {}, `득점 ${nt}팀 · 정답자 ${n}명 / 제출 ${r.answered ?? '-'}명`)));
  }));
}

function renderCurrent(joined) {
  const el = $('#current');
  const ph = game?.phase || 'none';
  const nAns = Object.keys(live).length;
  const sig = [Object.keys(players).length ? 1 : 0, Object.keys(teams).length, ph, game?.qKey, nAns, keyPick, rekey, busy, JSON.stringify(results[game?.qKey]?.correct || {}),
    ph === 'lobby' || ph === 'none' ? joined : '', Object.keys(results).length, game?.board ? 1 : 0].join('|');
  if (sig === curSig) { tick(); return; }
  curSig = sig;

  if (!Object.keys(players).length) {
    el.replaceChildren(h('div', { class: 'card' },
      h('p', {}, '아직 참가자 명단이 없어요.'),
      h('button', { class: 'primary big', onclick: () => resetGame(false) }, '명단 등록하고 방 열기'),
    ));
    return;
  }

  const q = game?.question;
  const box = h('div', { class: 'card current' });

  if (q && ph === 'ready') {
    box.append(
      h('p', { class: 'round' }, qTitle(q)),
      h('p', {}, `폰에 ${TYPE_NAME[q.type]} 버튼을 보냈어요. 아직 잠겨 있어요.`),
      h('p', { class: 'muted' }, `제한 시간 ${q.duration ? `${q.duration}초` : '없음 (직접 마감)'} · 배점 ${q.points}점`),
      h('button', { class: 'primary big', onclick: startQ, disabled: busy }, '답 받기 시작'),
      h('button', { class: 'ghost', onclick: () => act(() => D.write({ 'game/phase': 'lobby' })) }, '취소하고 대기로'),
    );
  } else if (q && ph === 'open') {
    box.append(
      h('p', { class: 'round' }, qTitle(q)),
      h('div', { class: 'bigcount' }, h('strong', {}, `${nAns}`), ` / ${joined}팀 제출`),
      h('div', { class: 'timer', id: 'htimer' }),
      h('button', { class: 'primary big', onclick: () => act(closeQ) }, '마감하기'),
      h('p', { class: 'muted' }, '마감하면 정답을 찍는 칸이 나와요.'),
    );
  } else if (q && ph === 'closed') {
    box.append(
      h('p', { class: 'round' }, qTitle(q)),
      h('div', { class: 'bigcount' }, h('strong', {}, `${nAns}`), ` / ${joined}팀 제출`),
      keyPicker(q),
    );
  } else if (q && ph === 'revealed') {
    const r = results[game.qKey] || {};
    const n = Object.keys(r.correct || {}).length;
    box.append(
      h('p', { class: 'round' }, qTitle(q)),
      h('p', { class: 'hostans' }, `정답: ${fmtAns(q, r.key)}`),
      h('p', {}, `득점 팀 ${Object.keys(scoringTeams(players, r)).length}팀 · 정답자 ${n}명 / 제출 ${r.answered ?? nAns}명`),
      h('div', { class: 'chips' }, ...Object.keys(scoringTeams(players, r)).sort().map((t) => teamChip(t))),
      h('p', { class: 'muted' }, '오른쪽 팀 대표 목록에서 정답을 인정하거나 취소할 수 있어요. 직접 인정한 정답은 무조건 1점이에요.'),
    );
    if (rekey) box.append(keyPicker(q));
    else box.append(h('button', { class: 'ghost', onclick: () => { rekey = true; render(); } }, '정답 다시 고르기'));
  } else if (ph === 'ranking') {
    box.append(h('p', { class: 'round' }, game.board?.final ? '최종 순위 발표 중' : '중간 순위 발표 중'));
    if (lastBoard) {
      box.append(h('table', { class: 'rank' },
        h('tr', {}, h('th', {}, '순위'), h('th', {}, '팀'), h('th', {}, '점수'), h('th', {}, '주관식 차이'), h('th', {}, '걸린 시간')),
        ...lastBoard.slice(0, 15).map((x) => h('tr', {}, h('td', {}, x.rank), h('td', {}, x.name), h('td', {}, x.score),
          h('td', {}, x.diff >= 1e6 ? '미제출' : Math.round(x.diff * 100) / 100), h('td', {}, `${(x.time / 1000).toFixed(1)}초`)))));
      box.append(h('p', { class: 'muted' }, '동점이면 주관식에서 팀원 중 가장 가까운 답의 차이가 작은 팀, 그다음 맞힌 문제를 팀에서 가장 빨리 낸 시간이 짧은 팀이 앞서요.'));
    }
  } else {
    box.append(h('p', {}, `QR 대기 중이에요. 지금 ${joined}팀 대표가 들어왔어요.`));
  }

  if (ph !== 'ready' && ph !== 'open' && ph !== 'closed') box.append(sendForm());
  if (Object.keys(results).length && ph !== 'open' && ph !== 'closed') {
    box.append(h('div', { class: 'boardbtns' },
      h('button', { class: 'ghost', onclick: () => showBoard(false), disabled: busy }, '중간 순위 보기'),
      h('button', { class: 'primary', onclick: () => showBoard(true), disabled: busy }, '최종 순위 발표'),
    ));
  }
  el.replaceChildren(box);
  tick();
}

function keyPicker(q) {
  const wrap = h('div', { class: 'keypick' }, h('p', { class: 'label' }, '정답 찍기'));
  const cnt = (v) => Object.values(live).filter((a) => String(a.v) === String(v)).length;
  if (q.type === 'ox' || q.type === 'mc') {
    const vals = q.type === 'ox' ? ['O', 'X'] : [1, 2, 3, 4];
    const row = h('div', { class: `keyrow ${q.type}` });
    vals.forEach((v) => row.append(h('button', {
      class: `keybtn${String(keyPick) === String(v) ? ' sel' : ''}`,
      onclick: () => { keyPick = v; render(); },
    }, h('b', {}, q.type === 'ox' ? v : MARKS[v - 1]), h('small', {}, `${cnt(v)}명`))));
    wrap.append(row);
  } else {
    wrap.append(h('input', { id: 'numKey', class: 'num', inputmode: 'decimal', placeholder: '정답 숫자', autocomplete: 'off' }));
    wrap.append(h('p', { class: 'muted' }, '똑같이 맞힌 사람만 자동으로 정답 처리돼요. 비슷하게 쓴 사람은 목록에서 직접 인정할 수 있어요.'));
  }
  wrap.append(h('button', { class: 'primary big', onclick: judgeQ, disabled: busy }, '이 정답으로 채점'));
  return wrap;
}

function sendForm() {
  if (!draft || results[`q${draft.no}`]) draft = draftFor(nextNo());
  const d = draft;
  const form = h('div', { class: 'openform' }, h('p', { class: 'label' }, '다음 문제'));
  const seg = (opts, cur, onpick) => h('div', { class: 'seg' }, ...opts.map(([v, t]) => h('button', {
    class: String(cur) === String(v) ? 'on' : '', onclick: () => { onpick(v); curSig = ''; render(); },
  }, t)));
  form.append(
    h('div', { class: 'frow' }, h('label', {}, '번호'),
      h('input', {
        class: 'small-num', type: 'number', min: '1', value: d.no,
        onchange: (e) => { draft = draftFor(Math.max(1, Number(e.target.value) || 1)); curSig = ''; render(); },
      }),
      h('small', { class: 'muted' }, PLAN[d.no] ? '퀴즈 순서대로 채웠어요' : '예비 퀴즈')),
    h('div', { class: 'frow' }, h('label', {}, '유형'),
      seg([['ox', 'O/X'], ['mc', '객관식 ①~④'], ['num', '주관식 (숫자)']], d.type, (v) => { d.type = v; d.duration = DEFAULT_SECONDS[v]; })),
    h('div', { class: 'frow' }, h('label', {}, '제한 시간'),
      h('input', { class: 'small-num', type: 'number', min: '0', value: d.duration, onchange: (e) => { d.duration = Math.max(0, Number(e.target.value) || 0); } }),
      h('small', { class: 'muted' }, '초 (0이면 직접 마감)')),
    h('div', { class: 'frow' }, h('label', {}, '배점'),
      h('input', { class: 'small-num', type: 'number', min: '1', value: d.points, onchange: (e) => { d.points = Math.max(1, Number(e.target.value) || 1); } }),
      h('small', { class: 'muted' }, '점')),
    h('div', { class: 'btnrow' },
      h('button', { class: 'ghost big', onclick: () => sendQ(d, false), disabled: busy }, '폰에 미리 보내기'),
      h('button', { class: 'primary big', onclick: () => sendQ(d, true), disabled: busy }, '바로 시작')),
  );
  return form;
}

function teamChip(tid) {
  const t = teams[tid] || {};
  const [bg, fg] = EL_COLOR[t.el] || ['#444', '#fff'];
  return h('span', { class: 'chip team', style: `background:${bg};color:${fg};border-color:${bg}` }, `${t.stem || ''} ${t.name || tid}`);
}

// 팀마다 한 줄: 대표 접속 여부, 이번 문제 답, 정답 인정, 기기 해제, 팀 점수
function renderPlayers() {
  const q = game?.question;
  const ts = teamScores(players, results, teams);
  const r = game?.qKey ? results[game.qKey] : null;
  const showToggle = game?.phase === 'revealed' && r;
  const hitTeams = r ? scoringTeams(players, r) : {};
  const order = Object.keys(teams).sort((x, y) => (teams[x].order || 0) - (teams[y].order || 0));
  const inTeams = order.filter((t) => Object.values(players).some((p) => p.team === t && p.uid)).length;
  $('#filters').replaceChildren(h('span', { class: 'muted small' }, `대표 접속 ${inTeams}/${order.length}팀`));
  $('#players').replaceChildren(...order.map((t) => {
    const ms = Object.entries(players).filter(([, p]) => p.team === t).map(([id, p]) => ({ id, ...p }));
    const rep = ms.find((p) => p.uid) || null;
    // 이번 문제에 답한 팀원 (보통 대표 한 명). 대표가 바뀌었으면 예전 대표의 답도 보여요.
    const answered = ms.filter((p) => live[p.id]);
    const who = answered[0] || rep;
    const a = who ? live[who.id] : null;
    const right = !!(who && r?.correct?.[who.id]);
    const sub = rep
      ? h('span', { class: 'tsub' }, h('b', {}, rep.name), rep.email ? h('small', { class: 'muted' }, ` ${rep.email.split('@')[0]}`) : null)
      : h('span', { class: 'tsub muted' }, '미접속');
    return h('div', { class: `trow${rep ? '' : ' absent'}${showToggle && hitTeams[t] ? ' hit' : ''}` },
      h('span', { class: `dot${rep ? ' on' : ''}`, title: rep ? '대표 접속 중' : '아직 아무도 안 들어옴' }),
      teamChip(t),
      sub,
      h('span', { class: `pans${showToggle && a ? (right ? ' right' : ' wrong') : ''}` },
        q && a ? `${fmtAns(q, a.v)}${answered.length > 1 ? ` 외 ${answered.length - 1}` : ''}` : (q && rep && game?.phase === 'open' ? '…' : '')),
      showToggle && who && (a || right)
        ? h('button', { class: `tiny${right ? '' : ' ghost'}`, onclick: () => toggleCorrect(who.id), title: `직접 인정하면 배점과 상관없이 ${MANUAL_POINTS}점` },
          right ? (isManual(r, who.id) ? `인정 취소 (${MANUAL_POINTS}점)` : '정답 취소') : `정답 인정 (+${MANUAL_POINTS}점)`)
        : h('span', {}),
      rep ? h('button', { class: 'tiny ghost', onclick: () => release(rep.id) }, '기기 해제') : h('span', {}),
      h('strong', { class: 'tscore' }, `${ts[t] || 0}점`),
    );
  }));
}

function tick() {
  if (!game || game.phase !== 'open') return;
  const el = document.getElementById('htimer');
  if (!game.closesAt) { if (el) el.textContent = '제한 시간 없음'; return; }
  const s = Math.ceil((game.closesAt - D.now()) / 1000);
  if (el) el.textContent = s > 0 ? `${s}초 남음` : '시간 종료';
  if (s <= 0 && $('#autoClose').checked && !closing) {
    closing = true;
    closeQ().catch(console.error).finally(() => { setTimeout(() => { closing = false; }, 1500); });
  }
}
