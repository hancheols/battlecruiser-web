// 함선 이름 변경: 기기에 저장된 옛 함선 이름을 새 이름으로 바꾼다. 다른 스크립트보다 먼저(defer 없이) 읽혀야 한다.
// 클라우드 복원은 저장을 덮어쓴 뒤 화면을 다시 불러오므로, 복원된 옛 저장도 이 단계에서 함께 바뀐다.
// 함장 이름(프로필 lastName)은 이용자가 정한 글자이므로 건드리지 않는다.
(() => {
  'use strict';
  const RENAMES = [['야마토', '무사시']];
  const GAME_KEY = /^(starfleet-|planet-|neptune-|magenta-|kepler-|tapao-)[a-z0-9-]*$/;
  const SKIP_KEY = /^starfleet-(cloud|age)-/;
  const PROFILE_KEY = 'starfleet-commander-profile-v1';
  const rename = text => RENAMES.reduce((value, [from, to]) => value.split(from).join(to), text);
  try {
    const keys = [];
    for (let index = 0; index < localStorage.length; index += 1) keys.push(localStorage.key(index));
    keys.forEach(key => {
      if (!key || !GAME_KEY.test(key) || SKIP_KEY.test(key)) return;
      const value = localStorage.getItem(key);
      if (!value || !RENAMES.some(([from]) => value.includes(from))) return;
      if (key === PROFILE_KEY) {
        try {
          const profile = JSON.parse(value);
          if (!profile || typeof profile !== 'object') return;
          const lastName = profile.lastName;
          const next = JSON.parse(rename(value));
          if (lastName !== undefined) next.lastName = lastName;
          localStorage.setItem(key, JSON.stringify(next));
        } catch (_) {}
        return;
      }
      localStorage.setItem(key, rename(value));
    });
  } catch (_) {}
})();
