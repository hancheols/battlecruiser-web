// 안드로이드의 뒤로 가기(브라우저의 뒤로 가기): 열린 창을 닫거나 이전 화면으로 돌아가고, 함교에서 더 돌아갈 곳이 없을 때만 "게임을 종료하시겠습니까?" 팝업을 띄운다.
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
        watcher.onclose = () => { watcher = null; if (!leaving && !reloading) onBack(); };
      } catch { watcher = null; }
      return;
    }
    if (armed()) return;
    try { history.pushState({ [KEY]: true }, ''); } catch { /* 기록을 쌓지 못해도 게임은 그대로 동작한다. */ }
  }

  // ── 뒤로 가기 = 이전 화면 ──────────────────────────────────────────────
  // 열린 창이 있으면 맨 위 창의 뒤로(‹)·닫기(×) 버튼을, 없으면 바깥 배경막을 대신 누른다.
  // 함교가 아닌 메인 화면이면 함교로 간다. 전투 중에는 철수 확인 창을 띄운다.
  // 함교에서 더 돌아갈 곳이 없을 때(또는 대신 누를 버튼이 없는 장면일 때)만 종료 팝업을 띄운다.
  const shown = el => {
    if (!el?.isConnected || el.disabled || el.closest('[hidden],[inert]')) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  };
  const clampX = x => Math.min(innerWidth - 1, Math.max(0, x)), clampY = y => Math.min(innerHeight - 1, Math.max(0, y));
  const onTop = (el, x, y) => { const hit = document.elementFromPoint(clampX(x), clampY(y)); return Boolean(hit) && (hit === el || el.contains(hit)); };
  const centerOnTop = el => { const r = el.getBoundingClientRect(); return onTop(el, r.left + r.width / 2, r.top + r.height / 2); };
  const cornerOnTop = el => { const r = el.getBoundingClientRect(); return [[r.left + 6, r.top + 6], [r.right - 6, r.top + 6], [r.left + 6, r.bottom - 6], [r.right - 6, r.bottom - 6]].some(([x, y]) => onTop(el, x, y)); };
  function kindOf(el) {
    const label = el.getAttribute('aria-label') || '', cls = typeof el.className === 'string' ? el.className : '', text = el.textContent.trim();
    const attrs = [...el.attributes].map(a => a.name).join(' ');
    if (/이전|다음|비우기|지우기/.test(label) || /(^|[\s-])(prev|previous|next|nav)($|[\s-])/.test(cls)) return '';
    if (/^[‹←〈]\s*\S/.test(text) || /(^|\s|-)back($|\s)/.test(cls) || /data-[\w-]*-back\b/.test(attrs) || /뒤로|돌아가기|Back\b/.test(label) || text === '돌아가기') return 'back';
    if (/닫기|Close/.test(label) || /(^|\s|-)(close|x)($|\s)/.test(cls) || /data-[\w-]*-(close|cancel)\b/.test(attrs) || /^(×|✕|닫기)$/.test(text)) return 'close';
    return '';
  }
  // 겹친 창일수록 body 의 뒤쪽 자식이고, 같은 창 안에서는 뒤로(‹)를 닫기(×)보다, 닫기를 배경막보다 먼저 쓴다.
  const layerOf = el => { let node = el; while (node.parentElement && node.parentElement !== document.body) node = node.parentElement; return [...document.body.children].indexOf(node); };
  const RANK = { back: 2, close: 1, backdrop: 0 };
  function backTarget() {
    const found = [];
    for (const el of document.querySelectorAll('button,[role="button"]')) {
      if (overlay?.contains(el)) continue;
      const kind = kindOf(el);
      if (kind && shown(el) && centerOnTop(el)) found.push({ el, kind });
    }
    for (const el of document.querySelectorAll('[class*="backdrop"]')) {
      if (el.tagName !== 'CANVAS' && shown(el) && cornerOnTop(el)) found.push({ el, kind: 'backdrop' });
    }
    if (!found.length) return null;
    found.forEach(item => { item.layer = layerOf(item.el); });
    found.sort((a, b) => (b.layer - a.layer) || (RANK[b.kind] - RANK[a.kind]));
    return found[0].el;
  }
  // 전투 화면: 철수 확인 창이면 '계속'(전투로 복귀), 결과 화면이면 '돌아가기', 출격 전이면 '우주지도', 전투 중이면 철수 확인 창.
  function battleBack() {
    const pick = sel => { const el = document.querySelector(sel); return shown(el) ? el : null; };
    const confirm = document.getElementById('forfeit-confirm');
    if (shown(confirm)) return pick('#forfeit-confirm [data-forfeit="no"]');
    const result = document.getElementById('battle-result');
    if (shown(result)) {
      const buttons = [...result.querySelectorAll('button')].filter(shown);
      return buttons.find(b => /돌아가기/.test(b.textContent)) || buttons.find(b => /복귀/.test(b.textContent)) || null;
    }
    if (shown(document.getElementById('battle-start'))) return pick('#battle-map');
    return pick('#battle-forfeit');
  }
  const blockingScene = () => {
    if (shown(document.getElementById('title-screen'))) return true;                        // 타이틀 화면은 맨 처음 화면이다
    return ['intro-video', 'game-ending'].some(id => shown(document.getElementById(id)));       // 오프닝 영상·엔딩
  };
  // 한 단계 뒤로 간다. 돌아갈 곳이 없으면 false.
  function stepBack() {
    if (blockingScene()) return false;
    const screen = document.querySelector('#app .screen.active')?.id;
    let target = null;
    if (screen === 'battle') {
      target = backTarget();
      if (target && target.closest('#battle')) target = null;                             // 전투 화면 자체 버튼은 아래 규칙으로만 누른다
      target = target || battleBack();
    } else target = backTarget();
    if (target) {
      target.click();
      // 눌러도 그대로면(장면 대사처럼 버튼이 막힌 경우) 돌아갈 곳이 없는 것으로 보고 종료 팝업을 띄운다.
      setTimeout(() => { if (!overlay && shown(target) && (target.matches('[class*="backdrop"]') ? cornerOnTop(target) : centerOnTop(target))) show(); }, 450);
      return true;
    }
    if (screen && screen !== 'home' && screen !== 'battle') {
      const center = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      if (center && !center.closest('#app')) return false;                                // 버튼 없는 창이 화면을 덮고 있다
      const home = document.querySelector('.fixed-nav [data-screen="home"]');
      if (home) home.click(); else window.show?.('home');
      return document.querySelector('#app .screen.active')?.id === 'home';
    }
    return false;
  }
  function onBack() {
    if (overlay) { stay(); return; }
    if (stepBack()) arm(); else show();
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
      <h2 id="exit-guard-title">${t('게임을 종료하시겠습니까?', 'Quit the game?')}</h2>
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
      overlay.querySelector('#exit-guard-title').textContent = t('뒤로 가기를 한 번 더 눌러 주십시오', 'Press Back once more');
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
    if (overlay) close(); else if (!stepBack()) show();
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

  window.exitGuard = { show, close, back: onBack, isOpen: () => Boolean(overlay) };
})();
