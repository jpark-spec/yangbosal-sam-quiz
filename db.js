// 데이터 연결 계층. 주소 끝에 ?mock=1 을 붙이면 이 컴퓨터 안에서만 도는 리허설 모드가 됩니다.
export const MOCK = new URLSearchParams(location.search).has('mock');

let impl = null;

export async function connect() {
  impl = MOCK ? await import('./mock.js') : await import('./firebase-impl.js');
  return impl.connect();
}

export const listen = (path, cb) => impl.listen(path, cb);
export const read = (path) => impl.read(path);
export const write = (updates) => impl.write(updates); // 여러 경로를 한 번에 저장
export const ts = () => impl.ts(); // 서버 시각
export const now = () => impl.now(); // 서버 기준 현재 시각(ms)
