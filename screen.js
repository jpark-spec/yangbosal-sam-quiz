// 행사장 큰 화면: QR 대기, 준비·제출 현황, 정답 분포, 순위
import * as D from './db.js';
import { PLAY_URL } from './config.js';
import {
  h, MARKS, qTitle, typeGuide, sortByName, fmtAns,
} from './ui.js';

const app = document.getElementById('app');
const foot = document.getElementById('foot');
let game = null;
let players = {};
let results = {};
let rosterCount = 0;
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
  setInterval(tick, 300);
}

function render() {
  const joined = Object.values(players).filter((p) => p.uid);
  foot.textContent = `접속 ${joined.length} / ${rosterCount}명`;
  const ph = game?.phase || 'lobby';
  const sig = [ph, game?.qKey, game?.answered, JSON.stringify(game?.reveal || null), JSON.stringify(game?.board || null),
    joined.length, JSON.stringify(results[game?.qKey]?.correct || {})].join('|');
  if (sig === lastSig) return;
  lastSig = sig;

  if (ph === 'ranking' && game.board) app.replaceChildren(board(game.board));
  else if (ph === 'lobby' || !game?.question) app.replaceChildren(lobby(joined));
  else app.replaceChildren(questionBoard(ph, joined.length));
  tick();
}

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
      h('p', { class: 'eyebrow' }, '2027 丁未년'),
      h('h1', { class: 'title huge' }, '양보살 퀴즈'),
      h('p', { class: 'lead' }, 'QR을 찍고 이름과 생년월일로 입장하세요.'),
      h('p', { class: 'url' }, playUrl),
      h('p', { class: 'joined' }, h('strong', {}, joined.length), ` / ${rosterCount}명 입장`),
      h('div', { class: 'chips' }, ...[...joined].sort(sortByName).map((p) => h('span', { class: 'chip on' }, p.name))),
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
  wrap.append(h('p', { class: 'lead strong' }, `정답자 ${Object.keys(r.correct || {}).length}명`));
  return wrap;
}

function board(b) {
  const rows = b.rows || [];
  if (b.final) {
    const top = rows.filter((r) => r.rank <= 3);
    const rest = rows.filter((r) => r.rank > 3).slice(0, 7);
    return h('div', { class: 'board finale' },
      h('p', { class: 'round big' }, '2027 丁未년 양보살 퀴즈'),
      h('h1', { class: 'title huge' }, '최종 순위'),
      h('div', { class: 'podium' }, ...top.map((r) => h('div', { class: `step r${Math.min(r.rank, 3)}` },
        h('span', { class: 'rank' }, `${r.rank}위`), h('span', { class: 'pname' }, r.name), h('small', {}, `${r.score}점`)))),
      rest.length ? h('ol', { class: 'ranklist big' }, ...rest.map((r) => h('li', {},
        h('span', { class: 'rk' }, `${r.rank}위`), h('span', { class: 'nm' }, r.name), h('span', { class: 'sc' }, `${r.score}점`)))) : null,
    );
  }
  return h('div', { class: 'board' },
    h('h1', { class: 'title huge' }, '중간 순위'),
    h('ol', { class: 'ranklist big cols' }, ...rows.slice(0, 10).map((r) => h('li', {},
      h('span', { class: 'rk' }, `${r.rank}위`), h('span', { class: 'nm' }, r.name), h('span', { class: 'sc' }, `${r.score}점`)))),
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
