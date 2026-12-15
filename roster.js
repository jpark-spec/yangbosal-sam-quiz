// 입장 확인 도구
// 실제 명단(이름)과 생년월일 해시는 코드에 넣지 않고 Firebase에만 둡니다.
// (공개 저장소에 올려도 생년월일을 알아낼 수 없게 하기 위해서예요.)

// 생년월일 확인값: 6자리(YYMMDD) 기준
export async function hashBirth(id, yymmdd) {
  const data = new TextEncoder().encode(`ybs27|${id}|${yymmdd}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

// 입력한 생년월일을 6자리로 맞춥니다. 19880302, 880302, 88.03.02 모두 → 880302
export function normBirth(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length === 8) return d.slice(2);
  if (d.length === 6) return d;
  return null;
}

export const normName = (s) => String(s || '').replace(/\s+/g, '');

// 리허설 모드(?mock=1)에서만 쓰는 가상 명단. 생년월일은 모두 000101 (2000년 1월 1일)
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
export const DEMO_BIRTH = '000101';

// 팀 색 (오행)
export const EL_COLOR = {
  wood: ['#2f6db5', '#fff'], fire: ['#c8372d', '#fff'], earth: ['#e0a92e', '#2a1d05'], metal: ['#ece4d6', '#1d1512'], water: ['#1e3354', '#dbe6ff'],
};
