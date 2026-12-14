// 화면 조각을 만드는 작은 도구들. 사람이 입력한 값은 항상 글자로만 넣습니다.
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const MARKS = ['①', '②', '③', '④'];
export const TYPE_NAME = { ox: 'O/X', mc: '객관식', num: '주관식' };

export function fmtAns(q, v) {
  if (v == null) return '미제출';
  if (q.type === 'mc') return MARKS[v - 1] || String(v);
  return String(v);
}

export function qTitle(q) {
  return `Q${q.no} · ${TYPE_NAME[q.type] || ''}`;
}

export function typeGuide(q) {
  if (q.type === 'ox') return 'O 또는 X를 고르세요';
  if (q.type === 'mc') return '①~④ 중 하나를 고르세요';
  return '숫자로 답하세요';
}

export const sortByName = (a, b) => a.name.localeCompare(b.name, 'ko');

// 계획표: 번호별 기본 유형 (문제 내용은 담지 않음)
// Q1~5 O/X, Q6~11 객관식, Q12 주관식. 13번부터는 예비 퀴즈로 직접 고릅니다.
export const PLAN = {
  1: 'ox', 2: 'ox', 3: 'ox', 4: 'ox', 5: 'ox',
  6: 'mc', 7: 'mc', 8: 'mc', 9: 'mc', 10: 'mc', 11: 'mc',
  12: 'num',
};
export const DEFAULT_SECONDS = { ox: 15, mc: 20, num: 30 };
