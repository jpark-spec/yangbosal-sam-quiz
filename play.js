// 참가자 폰 화면
import * as D from './db.js';
import { hashBirth, normBirth, normName, EL_COLOR } from './roster.js';
import { h, fmtAns, qTitle, typeGuide, MARKS } from './ui.js';
import { teamScores, scoringTeams } from './scoring.js';

const app = document.getElementById('app');
let uid = null;
let me = null;
let game = null;
let players = {};
let results = {};
let roster = null;
let teams = {};
let myAns = null;
let ansPath = null;
let unsubAns = null;
let pick = null;
let numDraft = '';
let busy = false;
let msg = '';
let lastKey = null;
let lastQKey = null;
const form = { name: '', birth: '' };

boot();

async function boot() {
  app.replaceChildren(h('div', { class: 'center' }, h('p', { class: 'muted' }, '양보살 신당에 연결하는 중…')));
  try {
    uid = await D.connect();
  } catch (e) {
    console.error(e);
    app.replaceChildren(h('div', { class: 'center' }, h('p', { class: 'msg' }, '연결하지 못했어요. 와이파이나 데이터를 확인하고 새로고침해 주세요.')));
    return;
  }
  me = (await D.read(`claims/${uid}`).catch(() => null)) || null;
  roster = await D.read('roster').catch(() => null);
  D.listen('game', (v) => {
    game = v;
    if ((game?.qKey || null) !== lastQKey) { lastQKey = game?.qKey || null; pick = null; numDraft = ''; msg = ''; }
    watchAnswer();
    render();
  });
  D.listen('players', (v) => {
    players = v || {};
    if (me && players[me] && players[me].uid !== uid) me = null; // 진행자가 기기 연결을 풀었을 때
    if (me && Object.keys(players).length && !players[me]) me = null;
    watchAnswer();
    render();
  });
  D.listen('results', (v) => { results = v || {}; render(); });
  D.listen('teams', (v) => { teams = v || {}; lastKey = null; render(); });
  setInterval(tick, 400);
}

function watchAnswer() {
  const path = me && game?.qKey ? `answers/${game.qKey}/${me}` : null;
  if (path === ansPath) return;
  if (unsubAns) unsubAns();
  unsubAns = null;
  myAns = null;
  ansPath = path;
  if (path) unsubAns = D.listen(path, (v) => { myAns = v; render(); });
}

function myTeam() {
  return me ? players[me]?.team || null : null;
}

function myScore() {
  const t = myTeam();
  return t ? (teamScores(players, results, teams)[t] || 0) : 0;
}

function teamTag(tid) {
  const t = teams[tid];
  if (!t) return null;
  const [bg, fg] = EL_COLOR[t.el] || ['#444', '#fff'];
  return h('span', { class: 'chip team', style: `background:${bg};color:${fg};border-color:${bg}` }, `${t.stem} ${t.name}`);
}

function render(force) {
  const v = view();
  if (!force && v.key === lastKey) return;
  lastKey = v.key;
  app.replaceChildren(v.build());
  tick();
}
const rerender = () => render(true);

function view() {
  if (!me) return { key: `login|${msg}|${busy}`, build: buildLogin };
  const ph = game?.phase || 'lobby';
  const res = game?.qKey ? results[game.qKey] || null : null;
  const key = ['g', me, ph, game?.qKey || '', myAns ? 'a' : '-', pick ?? '', msg, myScore(),
    res ? JSON.stringify(res.correct || {}) + res.key : '', JSON.stringify(game?.board || null)].join('|');
  return { key, build: () => buildGame(ph, game?.question || null, res) };
}

// ---------- 입장 ----------
function buildLogin() {
  const name = h('input', {
    class: 'field', placeholder: '이름', autocomplete: 'off', value: form.name,
    oninput: (e) => { form.name = e.target.value; },
  });
  const birth = h('input', {
    class: 'field', placeholder: '생년월일 6자리 (예: 880302)', inputmode: 'numeric', autocomplete: 'off', value: form.birth,
    oninput: (e) => { form.birth = e.target.value; },
    onkeydown: (e) => { if (e.key === 'Enter') doLogin(); },
  });
  const wrap = h('div', { class: 'login' },
    h('p', { class: 'eyebrow' }, '2027 丁未년'),
    h('h1', { class: 'title' }, '양보살 퀴즈'),
    h('p', { class: 'muted' }, '이름과 생년월일을 넣고 신당에 들어오세요.'),
    h('p', { class: 'notice' }, '한 팀에 한 명만 들어올 수 있어요. 테이블에서 대표 한 명을 정해 주세요.'),
    h('div', { class: 'card loginform' },
      h('label', {}, '이름'), name,
      h('label', {}, '생년월일'), birth,
      h('button', { class: 'primary big', onclick: doLogin, disabled: busy }, busy ? '확인 중…' : '입장하기'),
    ),
  );
  if (msg) wrap.append(h('p', { class: 'msg' }, msg));
  setTimeout(() => { if (!form.name) name.focus(); }, 60);
  return wrap;
}

async function doLogin() {
  if (busy) return;
  const n = normName(form.name);
  const b = normBirth(form.birth);
  if (!n) { msg = '이름을 넣어 주세요.'; return rerender(); }
  if (!b) { msg = '생년월일을 6자리로 넣어 주세요. (예: 1988년 3월 2일 → 880302)'; return rerender(); }
  busy = true;
  rerender();
  try {
    if (!roster) roster = await D.read('roster').catch(() => null);
    if (!roster) { msg = '아직 방이 열리지 않았어요. 잠시 후 다시 눌러 주세요.'; return; }
    const pid = Object.keys(roster).find((id) => normName(roster[id].name) === n);
    if (!pid) { msg = '명단에서 이름을 찾지 못했어요. 띄어쓰기 없이 실명으로 넣어 주세요.'; return; }
    const p = players[pid];
    if (!p) { msg = '아직 방이 열리지 않았어요. 잠시 후 다시 눌러 주세요.'; return; }
    if (p.uid && p.uid !== uid) { msg = '이미 다른 기기에서 들어온 이름이에요. 진행자에게 말씀해 주세요.'; return; }
    const tid = roster[pid].team;
    const rep = tid ? await D.read(`teamClaims/${tid}`).catch(() => null) : null;
    if (rep && rep !== uid) {
      const repName = Object.values(players).find((x) => x.uid === rep)?.name;
      const tname = teams[tid]?.name || '이';
      msg = `${tname} 팀은 이미 ${repName ? `${repName}님이` : '다른 팀원이'} 대표로 들어왔어요. 한 팀에 한 명만 들어올 수 있어요.`;
      return;
    }
    if (p.uid !== uid) {
      const proof = await hashBirth(pid, b);
      try {
        const u = { [`claimProof/${uid}`]: proof, [`claims/${uid}`]: pid, [`players/${pid}/uid`]: uid };
        if (tid && rep !== uid) u[`teamClaims/${tid}`] = uid;
        await D.write(u);
      } catch (e) {
        console.warn(e);
        msg = '생년월일이 맞지 않아요. 다시 확인해 주세요. 계속 안 되면 진행자에게 말씀해 주세요.';
        return;
      }
    }
    me = pid;
    msg = '';
    watchAnswer();
  } catch (e) {
    console.warn(e);
    msg = '입장하지 못했어요. 잠시 후 다시 눌러 주세요.';
  } finally {
    busy = false;
    rerender();
  }
}

// ---------- 게임 ----------
function buildGame(ph, q, res) {
  const top = h('header', { class: 'bar' },
    h('span', { class: 'me' }, players[me]?.name || ''),
    h('span', { class: 'teamscore' }, teamTag(myTeam()), h('span', { class: 'badge alive' }, `팀 ${myScore()}점`)),
  );
  const body = h('main', { class: 'stage' });

  if (ph === 'ranking' && game?.board) {
    body.append(boardView(game.board));
  } else if (!game || ph === 'lobby' || !q) {
    body.append(note('입장 완료', '양보살이 문제를 준비하고 있어요.', '화면을 켜 둔 채 기다려 주세요.'));
  } else {
    body.append(h('p', { class: 'round' }, qTitle(q)), h('h2', { class: 'qtext' }, typeGuide(q)),
      h('p', { class: 'muted small' }, '문제는 앞의 큰 화면을 보세요.'));
    if (ph === 'ready') {
      body.append(h('div', { class: 'timer' }, '곧 시작해요'), answerForm(q, true));
    } else if (ph === 'open') {
      body.append(h('div', { class: 'timer', id: 'timer' }));
      if (!myAns) body.append(answerForm(q, false));
      else body.append(note('제출 완료', `내 답: ${fmtAns(q, myAns.v)}`, '제출한 답은 바꿀 수 없어요.'));
    } else if (ph === 'closed') {
      body.append(note('마감!', myAns ? `내 답: ${fmtAns(q, myAns.v)}` : '이번 문제는 답을 내지 못했어요.', '양보살이 정답을 고르는 중…'));
    } else if (ph === 'revealed') {
      body.append(resultView(q, res));
    }
  }
  if (msg) body.append(h('p', { class: 'msg' }, msg));
  return h('div', { class: 'game' }, top, body);
}

function note(title, line, sub) {
  return h('div', { class: 'card note' }, h('p', { class: 'note-title' }, title), line ? h('p', {}, line) : null,
    sub ? h('p', { class: 'muted' }, sub) : null);
}

function answerForm(q, locked) {
  const f = h('div', { class: `answers${locked ? ' locked' : ''}` });
  const choose = (v) => { if (!locked) { pick = v; render(); } };
  if (q.type === 'ox') {
    const row = h('div', { class: 'oxrow' });
    ['O', 'X'].forEach((v) => row.append(h('button', {
      class: `opt ox ox-${v}${pick === v ? ' sel' : ''}`, onclick: () => choose(v), disabled: locked,
    }, v)));
    f.append(row);
  } else if (q.type === 'mc') {
    const grid = h('div', { class: 'mcgrid' });
    MARKS.forEach((m, i) => grid.append(h('button', {
      class: `opt mc c${i + 1}${pick === i + 1 ? ' sel' : ''}`, onclick: () => choose(i + 1), disabled: locked,
    }, m)));
    f.append(grid);
  } else {
    f.append(h('input', {
      class: 'num', type: 'text', inputmode: 'decimal', placeholder: '숫자로 입력', value: numDraft, autocomplete: 'off',
      disabled: locked,
      oninput: (e) => { numDraft = e.target.value; },
      onkeydown: (e) => { if (e.key === 'Enter') submit(); },
    }));
  }
  if (!locked) {
    f.append(h('button', { class: 'primary big submit', disabled: q.type !== 'num' && pick == null, onclick: submit }, '이 답으로 제출'));
    f.append(h('p', { class: 'muted small' }, '제출하면 바꿀 수 없어요.'));
  }
  return f;
}

async function submit() {
  const q = game?.question;
  if (!q || busy || game.phase !== 'open') return;
  let v;
  if (q.type === 'num') {
    const raw = String(numDraft).replace(/,/g, '').trim();
    v = Number(raw);
    if (raw === '' || !Number.isFinite(v)) { msg = '숫자를 넣어 주세요.'; return rerender(); }
  } else {
    v = pick;
    if (v == null) return;
  }
  busy = true;
  try {
    await D.write({ [`answers/${game.qKey}/${me}`]: { v, t: D.ts() } });
    msg = '';
  } catch (e) {
    console.warn(e);
    msg = game?.phase !== 'open' ? '이미 마감됐어요.' : '제출하지 못했어요. 다시 눌러 주세요.';
  } finally {
    busy = false;
    rerender();
  }
}

function resultView(q, res) {
  const wrap = h('div', { class: 'result' });
  if (!res) return note('정답 공개 중', '', '');
  wrap.append(h('div', { class: 'answer' }, h('span', { class: 'muted' }, '정답'), h('strong', {}, fmtAns(q, res.key))));
  if (myAns) wrap.append(h('p', { class: 'mine' }, `내 답: ${fmtAns(q, myAns.v)} · ${res.correct?.[me] ? '정답' : '오답'}`));
  else wrap.append(h('p', { class: 'mine' }, '이번 문제는 답을 내지 못했어요.'));
  const t = myTeam();
  const hit = t && scoringTeams(players, res)[t];
  const mates = Object.keys(res.correct || {}).filter((pid) => players[pid]?.team === t).map((pid) => players[pid].name);
  if (hit) {
    wrap.append(h('div', { class: 'verdict ok' }, `우리 팀 득점! +${res.points || 1}점`));
    wrap.append(h('p', { class: 'muted center' }, `맞힌 사람: ${mates.join(', ')}`));
  } else {
    wrap.append(h('div', { class: 'verdict out' }, '우리 팀은 이번 문제 0점'));
  }
  wrap.append(h('p', { class: 'muted center' }, `우리 팀 지금까지 ${myScore()}점`));
  return wrap;
}

function boardView(board) {
  const rows = board.rows || [];
  const t = myTeam();
  const mine = rows.find((r) => r.id === t);
  const wrap = h('div', { class: 'result' });
  wrap.append(h('p', { class: 'note-title center' }, board.final ? '최종 팀 순위' : '중간 팀 순위'));
  if (mine) {
    wrap.append(h('div', { class: `verdict ${mine.rank <= 3 ? 'win' : 'ok'}` }, `우리 ${mine.name} 팀 ${mine.rank}위 · ${mine.score}점`));
    if (board.final && mine.rank <= 3) wrap.append(h('p', { class: 'center' }, '축하해요! 팀이 함께 무대로 나와 주세요'));
  }
  wrap.append(h('ol', { class: 'ranklist' }, ...rows.map((r) => h('li', { class: r.id === t ? 'me-row' : '' },
    h('span', { class: 'rk' }, `${r.rank}위`), h('span', { class: 'nm' }, `${r.stem} ${r.name}`), h('span', { class: 'sc' }, `${r.score}점`)))));
  return wrap;
}

function tick() {
  const el = document.getElementById('timer');
  if (!el || game?.phase !== 'open') return;
  if (!game.closesAt) { el.textContent = '답을 고르세요'; return; }
  const s = Math.ceil((game.closesAt - D.now()) / 1000);
  el.textContent = s > 0 ? `${s}초 남음` : '곧 마감돼요';
  el.classList.toggle('hurry', s <= 5);
}
