// 행사장 큰 화면: QR 대기, 준비·제출 현황, 정답 분포, 순위
import * as D from './db.js?v=3';
import { PLAY_URL } from './config.js?v=3';
import { EL_COLOR } from './roster.js?v=3';
import { scoringTeams } from './scoring.js?v=3';
import {
  h, MARKS, qTitle, typeGuide, sortByName, fmtAns,
} from './ui.js?v=3';

const app = document.getElementById('app');
const foot = document.getElementById('foot');
let game = null;
let players = {};
let results = {};
let rosterCount = 0;
let teams = {};
let lastSig = '';

const playUrl = PLAY_URL || new URL(`./${D.MOCK ? '?mock=1' : ''}`, location.href).href;

boot();

async function boot() {
  app.replaceChildren(h('p', { class: 'muted center' }, '연결하는 중…'));
  await D.connect();
  D.listen('game', (v) => { game = v; render(); });
  D.listen('players', (v) => { players = v || {}; render(); });
  D.listen('results', (v) => { results = v || {}; render(); });
  D.listen('roster', (v) => { rosterCount = Object.keys(v || {}).length; lastSig = ''; render(); });
  D.listen('teams', (v) => { teams = v || {}; lastSig = ''; render(); });
  setInterval(tick, 300);
}

function render() {
  const joined = Object.values(players).filter((p) => p.uid);
  foot.textContent = `접속 ${joined.length} / ${rosterCount}명`;
  const ph = game?.phase || 'lobby';
  const sig = [ph, game?.qKey, game?.answered, JSON.stringify(game?.reveal || null), JSON.stringify(game?.board || null),
    joined.map((p) => p.team).join(','), JSON.stringify(results[game?.qKey]?.correct || {})].join('|');
  if (sig === lastSig) return;
  lastSig = sig;

  if (ph === 'ranking' && game.board) app.replaceChildren(board(game.board));
  else if (ph === 'lobby' || !game?.question) app.replaceChildren(lobby(joined));
  else app.replaceChildren(questionBoard(ph, joined.length));
  tick();
}

function teamChip(tid, on = true) {
  const t = teams[tid] || {};
  const [bg, fg] = EL_COLOR[t.el] || ['#444', '#fff'];
  return h('span', { class: `chip team${on ? '' : ' off'}`, style: on ? `background:${bg};color:${fg};border-color:${bg}` : '' }, `${t.stem || ''} ${t.name || tid}`);
}

const teamOrder = () => Object.keys(teams).sort((a, b) => (teams[a].order || 0) - (teams[b].order || 0));

function lobby(joined) {
  const qr = h('div', { class: 'qr' });
  try {
    const code = window.qrcode(0, 'M');
    code.addData(playUrl);
    code.make();
    qr.innerHTML = code.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
  } catch {
    qr.textContent = 'QR을 만들지 못했어요';
  }
  return h('div', { class: 'lobby' },
    h('div', { class: 'lobby-left' },
      h('p', { class: 'eyebrow' }, '2027 丁未년 · 팀 대항전'),
      h('h1', { class: 'title huge' }, '양보살 퀴즈'),
      h('p', { class: 'lead' }, 'QR을 찍고 회사 Google 계정으로 입장하세요. 팀마다 대표 한 명만 들어올 수 있어요.'),
      h('p', { class: 'url' }, playUrl),
      h('p', { class: 'joined' }, h('strong', {}, joined.length), ` / ${rosterCount}명 입장 · `,
        h('strong', {}, new Set(joined.map((p) => p.team)).size), ` / ${Object.keys(teams).length}팀`),
      h('div', { class: 'chips big' }, ...teamOrder().map((t) => teamChip(t, joined.some((p) => p.team === t)))),
    ),
    qr,
  );
}

function questionBoard(ph, joinedCount) {
  const q = game.question;
  const title = { ready: '곧 시작합니다', open: typeGuide(q), closed: '마감!', revealed: '정답 공개' }[ph] || '';
  const wrap = h('div', { class: 'board' },
    h('p', { class: 'round big' }, qTitle(q)),
    h('h1', { class: 'title huge' }, title),
  );
  if (ph === 'ready') {
    wrap.append(h('p', { class: 'lead' }, `${typeGuide(q)}${q.duration ? ` · 제한 시간 ${q.duration}초` : ''}${q.points > 1 ? ` · ${q.points}점` : ''}`));
    return wrap;
  }
  if (ph === 'open' || ph === 'closed') {
    const n = game.answered || 0;
    wrap.append(
      h('div', { class: 'progress' }, h('div', { class: 'fill', style: `width:${joinedCount ? Math.min(100, (n / joinedCount) * 100) : 0}%` })),
      h('p', { class: 'joined' }, h('strong', {}, n), ` / ${joinedCount}명 제출`),
    );
    if (ph === 'open') wrap.append(h('div', { class: 'timer huge', id: 'stimer' }));
    return wrap;
  }
  const rv = game.reveal || {};
  const r = results[game.qKey] || {};
  if (q.type === 'ox' || q.type === 'mc') {
    const vals = q.type === 'ox' ? ['O', 'X'] : [1, 2, 3, 4];
    const total = vals.reduce((s, v) => s + (rv.counts?.[v] || 0), 0) || 1;
    wrap.append(h('div', { class: `dist ${q.type}` }, ...vals.map((v) => {
      const n = rv.counts?.[v] || 0;
      return h('div', { class: `bar${String(v) === String(rv.key) ? ' right' : ''}` },
        h('span', { class: 'mark' }, q.type === 'ox' ? v : MARKS[v - 1]),
        h('div', { class: 'track' }, h('div', { class: 'fill', style: `width:${(n / total) * 100}%` })),
        h('span', { class: 'n' }, `${n}명`));
    })));
  } else {
    wrap.append(h('p', { class: 'answer-big' }, `정답 ${fmtAns(q, rv.key)}`));
  }
  const hit = scoringTeams(players, r);
  wrap.append(h('p', { class: 'lead strong' }, `득점 ${Object.keys(hit).length}팀 · 정답자 ${Object.keys(r.correct || {}).length}명`));
  wrap.append(h('div', { class: 'chips big center-chips' }, ...teamOrder().map((t) => teamChip(t, !!hit[t]))));
  return wrap;
}

function board(b) {
  const rows = b.rows || [];
  const row = (r) => {
    const [bg] = EL_COLOR[r.el] || ['#444'];
    return h('li', { style: `border-left:8px solid ${bg}` },
      h('span', { class: 'rk' }, `${r.rank}위`), h('span', { class: 'nm' }, `${r.stem} ${r.name}`), h('span', { class: 'sc' }, `${r.score}점`));
  };
  if (b.final) {
    const top = rows.filter((r) => r.rank <= 3);
    const rest = rows.filter((r) => r.rank > 3);
    return h('div', { class: 'board finale' },
      h('p', { class: 'round big' }, '2027 丁未년 양보살 퀴즈 팀 대항전'),
      h('h1', { class: 'title huge' }, '최종 순위'),
      h('div', { class: 'podium' }, ...top.map((r) => {
        const [bg, fg] = EL_COLOR[r.el] || ['#444', '#fff'];
        return h('div', { class: `step r${Math.min(r.rank, 3)}`, style: `border-color:${bg}` },
          h('span', { class: 'rank' }, `${r.rank}위`),
          h('span', { class: 'stem', style: `background:${bg};color:${fg}` }, r.stem),
          h('span', { class: 'pname' }, r.name), h('small', {}, `${r.score}점`));
      })),
      rest.length ? h('ol', { class: 'ranklist big' }, ...rest.map(row)) : null,
    );
  }
  return h('div', { class: 'board' },
    h('h1', { class: 'title huge' }, '중간 순위'),
    h('ol', { class: 'ranklist big cols6' }, ...rows.map(row)),
  );
}

function tick() {
  const el = document.getElementById('stimer');
  if (!el) return;
  if (game?.phase !== 'open' || !game.closesAt) { el.textContent = ''; return; }
  const s = Math.ceil((game.closesAt - D.now()) / 1000);
  el.textContent = s > 0 ? String(s) : '0';
  el.classList.toggle('hurry', s <= 5);
}
