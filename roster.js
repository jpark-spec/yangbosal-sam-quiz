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
export const DEMO_ROSTER = [
  '김가람', '이나래', '박다솜', '최라온', '정마루', '강바다',
  '조사랑', '윤아라', '장자람', '임차미', '한하늘', '오한결',
].map((name, i) => ({ id: `d${String(i + 1).padStart(2, '0')}`, name }));
export const DEMO_BIRTH = '000101';
