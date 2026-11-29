// 실수로 게임을 닫지 않게 하기: 안드로이드의 뒤로 가기(브라우저의 뒤로 가기)를 받아 "게임을 종료할까요?" 팝업을 먼저 띄운다.
// 원리: 방문 기록을 하나 더 쌓아 두면, 뒤로 가기는 게임을 닫는 대신 그 기록 하나를 되돌린다(popstate). 그때 팝업을 띄운다.
// 팝업이 떠 있을 때 뒤로 가기를 한 번 더 누르면 평소처럼 종료된다. 홈 버튼·최근 앱에서 밀어 닫기는 웹에서 막을 수 없다.
(() => {
  'use strict';
  const KEY = 'bcExitGuard';
  let overlay = null, leaving = false, reloading = false;
  const t = (ko, en) => window.gamePreferences?.get?.().language === 'en' ? en : ko;
  const armed = () => Boolean(history.state && history.state[KEY]);

  // 크롬은 사용자가 화면을 누르기 전에 쌓은 기록은 뒤로 가기 때 건너뛴다. 그래서 누를 때 쌓는다.
  function arm(event) {
    if (event && !event.isTrusted) return;                     // 코드가 만든 가짜 클릭은 세지 않는다
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    if (overlay || reloading || armed()) return;
    try { history.pushState({ [KEY]: true }, ''); } catch { /* 기록을 쌓지 못해도 게임은 그대로 동작한다. */ }
  }

  function close() {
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
      <small>${t('뒤로 가기를 한 번 더 눌러도 종료됩니다.', 'Press Back once more to quit.')}</small></div>`;
    document.body.append(overlay);
    overlay.querySelector('[data-exit="stay"]').focus();
  }

  // 종료 버튼: 창 닫기를 먼저 시도한다. 브라우저가 스크립트의 닫기를 허용하지 않으면 뒤로 가기를 한 번 더 누르도록 알린다.
  function quit() {
    leaving = true;
    try { window.close(); } catch { /* 닫기를 허용하지 않는 환경 */ }
    try { history.back(); } catch { /* 이전 화면이 없는 환경 */ }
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
    if (!armed()) { location.reload(); return; }
    reloading = true;
    window.addEventListener('popstate', () => location.reload(), { once: true });
    history.back();
    setTimeout(() => location.reload(), 600);
  };

  window.addEventListener('popstate', () => {
    if (reloading || leaving || armed()) return;
    show();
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

  window.exitGuard = { show, close, isOpen: () => Boolean(overlay) };
})();
