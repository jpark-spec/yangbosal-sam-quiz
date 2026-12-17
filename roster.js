// 입장 확인 도구
// 실제 명단(이름·팀)은 코드에 넣지 않고 Firebase에만 둡니다.

// 이 도메인의 Google 계정만 들어올 수 있어요. (database.rules.json 에도 같은 목록이 있어요)
export const ALLOWED_DOMAINS = ['sampartners.co.kr', 'samseoul.com'];

export function emailOk(email) {
  const m = String(email || '').toLowerCase().match(/@([^@]+)$/);
  return !!m && ALLOWED_DOMAINS.includes(m[1]);
}

export const normName = (s) => String(s || '').replace(/\s+/g, '');

// Google 계정 이름으로 명단에서 사람을 찾습니다.
// '박상진', '박상진 (Jin)', 'Jin 박상진', '박상진/BX' 같은 표기도 찾아요. 하나로 정해지지 않으면 null.
export function matchName(displayName, roster, email) {
  const ids = Object.keys(roster || {});
  // 명단에 메일이 등록된 사람은 메일로 먼저 찾아요. (roster/p00/emails)
  const em = String(email || '').toLowerCase();
  if (em) {
    const byMail = ids.filter((id) => Object.values(roster[id].emails || {}).some((x) => String(x).toLowerCase() === em));
    if (byMail.length === 1) return byMail[0];
  }
  const raw = String(displayName || '');
  const full = normName(raw);
  if (!full) return null;
  const exact = ids.filter((id) => normName(roster[id].name) === full);
  if (exact.length === 1) return exact[0];
  const noParen = normName(raw.replace(/[([{].*?[)\]}]/g, ''));
  const ex2 = ids.filter((id) => normName(roster[id].name) === noParen);
  if (ex2.length === 1) return ex2[0];
  const hangul = (raw.match(/[가-힣]+/g) || []);
  const hits = ids.filter((id) => hangul.includes(normName(roster[id].name)));
  if (hits.length === 1) return hits[0];
  return null;
}

// 리허설 모드(?mock=1)에서만 쓰는 가상 명단
export const DEMO_TEAMS = {
  t01: { name: '나무', stem: '甲', el: 'wood', order: 1 },
  t02: { name: '태양', stem: '丙', el: 'fire', order: 2 },
  t03: { name: '평야', stem: '己', el: 'earth', order: 3 },
  t04: { name: '석탑', stem: '庚', el: 'metal', order: 4 },
};
export const DEMO_ROSTER = [
  ['김가람', 't01'], ['이나래', 't01'], ['박다솜', 't01'],
  ['최라온', 't02'], ['정마루', 't02'], ['강바다', 't02'],
  ['조사랑', 't03'], ['윤아라', 't03'], ['장자람', 't03'],
  ['임차미', 't04'], ['한하늘', 't04'], ['오한결', 't04'],
].map(([name, team], i) => ({ id: `d${String(i + 1).padStart(2, '0')}`, name, team }));

// 팀 색 (오행)
export const EL_COLOR = {
  wood: ['#2f6db5', '#fff'], fire: ['#c8372d', '#fff'], earth: ['#e0a92e', '#2a1d05'], metal: ['#ece4d6', '#1d1512'], water: ['#1e3354', '#dbe6ff'],
};

// 화면에 팀을 보여 주는 순서 (Firebase 데이터는 그대로 두고 표시만 이 순서로)
export const TEAM_DISPLAY_ORDER = ['바다', '단비', '풀꽃', '나무', '보석', '강철', '석탑', '평야', '화산', '계곡', '촛불', '태양'];
export function teamRank(t) {
  const i = TEAM_DISPLAY_ORDER.indexOf(t?.name);
  return i >= 0 ? i : 100 + (t?.order || 0);
}
export const sortTeamIds = (teams) => Object.keys(teams || {}).sort((a, b) => teamRank(teams[a]) - teamRank(teams[b]));
