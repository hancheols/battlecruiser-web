// 실수로 게임을 닫지 않게 하기: 안드로이드의 뒤로 가기(브라우저의 뒤로 가기)를 받아 "게임을 종료할까요?" 팝업을 먼저 띄운다.
// 원리
//  · 안드로이드(앱): 크롬의 CloseWatcher 로 뒤로 가기를 받는다. 방문 기록을 쌓지 않으므로 '종료'를 누르면 창을 바로 닫을 수 있다.
//    (크롬은 방문 기록이 2개 이상인 창은 스크립트가 닫지 못하게 한다.)
//  · 그 밖의 브라우저: 방문 기록을 하나 더 쌓아, 뒤로 가기가 그 기록을 되돌릴 때(popstate) 팝업을 띄운다.
// 팝업이 떠 있을 때 뒤로 가기를 누르면 '계속하기'로 보고 팝업을 닫는다. 종료는 '종료' 버튼으로만 한다.
// 홈 버튼·최근 앱에서 밀어 닫기는 웹에서 막을 수 없다.
(() => {
  'use strict';
  const KEY = 'bcExitGuard';
  let overlay = null, leaving = false, reloading = false, watcher = null;
  const useWatcher = typeof window.CloseWatcher === 'function' && /Android/i.test(navigator.userAgentData?.platform || navigator.userAgent);
  const t = (ko, en) => window.gamePreferences?.get?.().language === 'en' ? en : ko;
  const armed = () => Boolean(history.state && history.state[KEY]);

  // 크롬은 사용자가 화면을 누르기 전에 쌓은 기록은 뒤로 가기 때 건너뛴다. 그래서 누를 때 쌓는다.
  function arm(event) {
    if (event && !event.isTrusted) return;                     // 코드가 만든 가짜 클릭은 세지 않는다
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    if (overlay || reloading) return;
    if (useWatcher) {
      if (watcher || document.querySelector('dialog[open]')) return;   // 연령 확인 같은 대화창이 떠 있으면 그 뒤로 가기는 건드리지 않는다
      try {
        watcher = new window.CloseWatcher();
        watcher.onclose = () => { watcher = null; if (!leaving && !reloading) show(); };
      } catch { watcher = null; }
      return;
    }
    if (armed()) return;
    try { history.pushState({ [KEY]: true }, ''); } catch { /* 기록을 쌓지 못해도 게임은 그대로 동작한다. */ }
  }

  // 뒤로 가기를 한 번 더 받았을 때: 팝업만 닫고, 다음 뒤로 가기도 다시 받는다.
  function stay() { close(); arm(); }
  function watchPopup() {
    if (!useWatcher) return;
    watcher?.destroy();
    watcher = null;
    try {
      watcher = new window.CloseWatcher();
      watcher.onclose = () => { watcher = null; if (!leaving && !reloading) stay(); };
    } catch { watcher = null; }
  }
  // 기록 방식 브라우저: 뒤로 가기를 받을 기록이 없으면 하나 쌓는다.
  function guard() {
    if (armed()) return;
    try { history.pushState({ [KEY]: true }, ''); } catch { /* 기록을 쌓지 못해도 게임은 그대로 동작한다. */ }
  }

  function close() {
    watcher?.destroy();
    watcher = null;
    overlay?.remove();
    overlay = null;
    leaving = false;
  }

  function show() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'exit-guard';
    overlay.innerHTML = `<div class="exit-guard-box" role="alertdialog" aria-modal="true" aria-labelledby="exit-guard-title" aria-describedby="exit-guard-text">
      <h2 id="exit-guard-title">${t('게임을 종료할까요?', 'Quit the game?')}</h2>
      <p id="exit-guard-text">${t('진행 중인 전투는 이어서 할 수 없습니다.', 'A battle in progress cannot be resumed.')}</p>
      <div class="exit-guard-actions"><button type="button" data-exit="stay">${t('계속하기', 'Keep playing')}</button><button type="button" data-exit="quit">${t('종료', 'Quit')}</button></div>
      <small>${t('뒤로 가기를 누르면 게임으로 돌아갑니다.', 'Press Back to return to the game.')}</small></div>`;
    overlay.setAttribute('popover', 'manual');                  // 최상위 층에 올려 타이틀·소개 영상·시나리오 화면보다 위에 보인다
    document.body.append(overlay);
    try { overlay.showPopover(); } catch { overlay.removeAttribute('popover'); }
    overlay.querySelector('[data-exit="stay"]').focus();
    watchPopup();
  }

  // 종료 버튼: 창 닫기를 먼저 시도한다. 브라우저가 스크립트의 닫기를 허용하지 않으면 뒤로 가기를 한 번 더 누르도록 알린다.
  function quit() {
    leaving = true;
    watcher?.destroy();
    watcher = null;
    try { window.close(); } catch { /* 닫기를 허용하지 않는 환경 */ }
    if (!useWatcher) {
      try {
        // 뒤로 가기용으로 쌓은 기록 위에 있으면 그것부터 되돌린 뒤 한 번 더 이전 화면으로 간다.
        if (armed()) window.addEventListener('popstate', () => history.back(), { once: true });
        history.back();
      } catch { /* 이전 화면이 없는 환경 */ }
    }
    setTimeout(() => {
      if (!overlay || !leaving) return;
      overlay.classList.add('is-leaving');
      overlay.querySelector('#exit-guard-title').textContent = t('뒤로 가기를 한 번 더 눌러 주세요', 'Press Back once more');
      overlay.querySelector('#exit-guard-text').textContent = t('그러면 게임이 종료됩니다.', 'The game will then close.');
      overlay.querySelector('[data-exit="quit"]').hidden = true;
      overlay.querySelector('small').hidden = true;
    }, 450);
  }

  // 게임 안에서 다시 불러올 때(계정 삭제·전환): 쌓아 둔 기록을 먼저 되돌려야 뒤로 가기 동작이 어긋나지 않는다.
  window.gameReload = () => {
    if (useWatcher || !armed()) { location.reload(); return; }
    reloading = true;
    window.addEventListener('popstate', () => location.reload(), { once: true });
    history.back();
    setTimeout(() => location.reload(), 600);
  };

  window.addEventListener('popstate', () => {
    if (useWatcher || reloading || leaving || armed()) return;
    if (overlay) close(); else show();
    guard();
  });

  // 창 단계에서 가장 먼저 받는다: 튜토리얼의 클릭 차단이나 타이틀 화면보다 앞서야 팝업 버튼이 눌린다.
  window.addEventListener('click', event => {
    if (overlay && overlay.contains(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const action = event.target.closest('[data-exit]')?.dataset.exit;
      if (action === 'stay') { close(); arm(event); }
      else if (action === 'quit') quit();
      return;
    }
    arm(event);
  }, true);
  for (const type of ['pointerup', 'touchend', 'keyup']) window.addEventListener(type, event => { if (!overlay || !overlay.contains(event.target)) arm(event); }, true);
  window.addEventListener('keydown', event => {
    if (!overlay || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
    arm(event);
  }, true);

  // 길게 누르기(PC 는 오른쪽 클릭)로 브라우저의 그림 메뉴(공유·다운로드·그리기 어시스트)가 뜨지 않게 한다. 입력 칸과 링크는 그대로 둔다.
  window.addEventListener('contextmenu', event => {
    if (!event.target.closest?.('input,textarea,[contenteditable="true"],a[href]')) event.preventDefault();
  }, true);

  window.exitGuard = { show, close, isOpen: () => Boolean(overlay) };
})();
