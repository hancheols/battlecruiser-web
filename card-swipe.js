// 함선 탐색 결과 카드 넘기기: 카드가 손가락(마우스)을 따라 움직인다.
// · 왼쪽으로 끌면 맨 위 카드가 밀려 나가고, 아래에 깔린 다음 카드가 커지며 나타난다.
// · 오른쪽으로 끌면 넘겼던 이전 카드가 왼쪽에서 손가락을 따라 되돌아온다.
// · 조금만 끌고 놓으면 원래 자리로 돌아가고, 충분히 끌거나 빠르게 튕기면 넘어간다. 첫 장·끝 장에서는 살짝 버티다 돌아온다.
// 쓰는 쪽(command-deck.js)이 주는 것: wrap(카드 자리), card(현재 카드), total(), current(), buildPeek(번호), show(번호), isLocked()
(() => {
  'use strict';
  const EASE = 'cubic-bezier(.22,.8,.26,1)';
  const THRESHOLD = .28;      // 카드 폭의 이 비율을 넘게 끌면 넘어간다
  const FLICK = .45;          // 이 속도(px/ms) 이상으로 튕기면 짧게 끌어도 넘어간다
  const STYLE_KEYS = ['transform', 'transform-origin', 'filter', 'z-index'];

  window.createCardSwipe = ({ wrap, card, total, current, buildPeek, show, isLocked }) => {
    let drag = null, move = null, finishNow = null;   // move: 지금 움직이는 중인 상태 {dir, target, peek, dx}
    const calm = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const width = () => card.offsetWidth || 300;
    const outside = () => (wrap.offsetWidth + width()) / 2 + 40;   // 카드가 화면 밖으로 완전히 나가는 거리

    // 등장 애니메이션(CSS)이 위치를 붙잡고 있으므로, 움직이기 전에 '자리 잡은 상태'로 바꾼다.
    function settleCard() {
      card.classList.remove('card-drop-reveal', 'card-linked-reveal', 'slide-from-left', 'slide-from-right', 'rarity-flash');
      card.classList.add('swipe-landed', 'revealed');
    }
    const clearStyles = element => STYLE_KEYS.forEach(key => element.style.removeProperty(key));

    function begin(dir) {
      end();
      settleCard();
      const target = current() + dir, edge = target < 0 || target >= total();
      let peek = null;
      if (!edge) {
        peek = buildPeek(target);
        peek.classList.add('swipe-peek');
        peek.style.left = `${card.offsetLeft}px`;
        peek.style.top = `${card.offsetTop + card.offsetHeight / 2}px`;
        peek.style.setProperty('width', `${card.offsetWidth}px`, 'important');
        peek.style.zIndex = dir > 0 ? '1' : '4';   // 다음 카드는 아래에, 되돌아오는 이전 카드는 위에
        if (peek.classList.contains('swipe-mystery')) peek.style.setProperty('height', `${card.offsetHeight}px`, 'important');   // 뒷면은 앞 카드와 같은 크기로
        wrap.append(peek);
      }
      card.style.zIndex = '3';
      move = { dir, target, edge, peek, dx: 0 };
    }

    // 손가락이 움직인 거리(dx)에 맞춘 두 카드의 모습
    function poses(dx) {
      const w = width(), tilt = calm() ? 0 : 1;
      if (move.edge) { const x = dx * .2; return { card: { transform: `translate3d(${x}px,0,0) rotate(${x / w * 7 * tilt}deg)`, filter: 'brightness(1)' }, peek: null }; }
      if (move.dir > 0) {
        const x = Math.min(0, dx), p = Math.min(1, -x / w);
        return {
          card: { transform: `translate3d(${x}px,${p * 12 * tilt}px,0) rotate(${Math.max(-14, x / w * 10) * tilt}deg)`, filter: 'brightness(1)' },
          peek: { transform: `translate3d(0,-50%,0) scale(${.93 + .07 * p})`, filter: `brightness(${.55 + .45 * p})` }
        };
      }
      const p = Math.max(0, Math.min(1, dx / w)), x = -(1 - p) * outside();
      return {
        card: { transform: `translate3d(0,0,0) scale(${1 - .06 * p})`, filter: `brightness(${1 - .4 * p})` },
        peek: { transform: `translate3d(${x}px,calc(-50% + ${(1 - p) * 14 * tilt}px),0) rotate(${-(1 - p) * 11 * tilt}deg)`, filter: 'brightness(1)' }
      };
    }
    function paint(element, pose) { element.style.transform = pose.transform; element.style.filter = pose.filter; }
    function render(dx) {
      move.dx = dx;
      const pose = poses(dx);
      card.style.transformOrigin = '50% 100%';
      paint(card, pose.card);
      if (move.peek && pose.peek) { move.peek.style.transformOrigin = '50% 100%'; paint(move.peek, pose.peek); }
    }

    // 넘기던 것을 흔적 없이 정리한다.
    function end() {
      if (finishNow) { const run = finishNow; finishNow = null; run(); return; }
      if (!move) return;
      move.peek?.remove();
      clearStyles(card);
      move = null;
    }

    // 손을 뗀 뒤: 넘어가거나(commit) 제자리로 돌아가는 움직임
    function release(commit, speed = 0) {
      if (!move) return;
      const state = move, w = width();
      let from = poses(state.dx), to;
      if (!commit) to = poses(0);
      else if (state.dir > 0) to = { card: { transform: `translate3d(${-outside()}px,${calm() ? 0 : 22}px,0) rotate(${calm() ? 0 : -15}deg)`, filter: 'brightness(1)' }, peek: { transform: 'translate3d(0,-50%,0) scale(1)', filter: 'brightness(1)' } };
      else to = poses(w);
      const rest = commit ? Math.max(0, 1 - Math.abs(state.dx) / w) : Math.min(1, Math.abs(state.dx) / w);
      const duration = Math.round(Math.max(160, Math.min(340, 150 + rest * 220 - Math.min(90, speed * 60))));
      const animations = [];
      const run = (element, a, b) => { if (element && a && b && element.animate) animations.push(element.animate([a, b], { duration, easing: EASE, fill: 'forwards' })); };
      run(card, from.card, to.card);
      run(state.peek, from.peek, to.peek);
      let done = false, timer = 0;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (finishNow === finish) finishNow = null;
        // 새 내용을 먼저 채운 다음 위치를 되돌려야, 지나간 카드가 한 순간 다시 보이지 않는다.
        if (commit && wrap.isConnected) show(state.target);
        clearStyles(card);
        animations.forEach(animation => animation.cancel());
        state.peek?.remove();
        if (move === state) move = null;
      };
      finishNow = finish;
      if (animations.length) animations[0].onfinish = finish;
      timer = setTimeout(finish, duration + 90);   // 화면이 가려져 애니메이션이 멈춰도 마무리한다
    }

    function speedOf(samples) {   // 마지막 0.1초 동안의 가로 속도(px/ms)
      const last = samples[samples.length - 1], first = samples.find(item => last.t - item.t <= 100) || last;
      return last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
    }

    function stopTracking() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      drag = null;
    }
    function onMove(event) {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.locked) {
        if (Math.hypot(dx, dy) < 8) return;
        if (Math.abs(dx) <= Math.abs(dy) * 1.1) { stopTracking(); return; }   // 세로 움직임은 카드 안 스크롤에 맡긴다
        drag.locked = true;
        drag.offset = Math.sign(dx) * 8;   // 방향을 알아내느라 지나간 거리만큼은 빼서 카드가 튀지 않게 한다
        wrap.classList.add('is-swiping');
      }
      event.preventDefault();
      const moved = dx - drag.offset, dir = moved <= 0 ? 1 : -1;
      if (!move || move.dir !== dir) begin(dir);
      drag.samples.push({ t: event.timeStamp, x: event.clientX });
      if (drag.samples.length > 12) drag.samples.shift();
      render(moved);
    }
    function onUp(event) {
      if (!drag || event.pointerId !== drag.id) return;
      const { locked, samples } = drag;
      stopTracking();
      wrap.classList.remove('is-swiping');
      if (!locked || !move) return;
      // 끌어서 넘긴 직후의 클릭은 무시한다(마우스).
      const swallow = e => { e.preventDefault(); e.stopPropagation(); };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, true), 60);
      const speed = speedOf(samples), dx = move.dx, toward = move.dir > 0 ? -1 : 1;
      const flicked = speed * toward > FLICK && Math.abs(dx) > 24;
      const flickedBack = speed * toward < -FLICK;
      const commit = !move.edge && !flickedBack && Math.sign(dx) === toward && (Math.abs(dx) > width() * THRESHOLD || flicked);
      release(commit, Math.abs(speed));
    }
    function onCancel(event) {
      if (!drag || event.pointerId !== drag.id) return;
      stopTracking();
      wrap.classList.remove('is-swiping');
      if (move) release(false);
    }

    wrap.addEventListener('pointerdown', event => {
      if (event.button > 0 || drag || wrap.hidden || isLocked()) return;
      const hit = event.target.closest('.ship-exploration-card');
      if (hit !== card) return;
      end();
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, locked: false, offset: 0, samples: [{ t: event.timeStamp, x: event.clientX }] };
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    });
    wrap.addEventListener('dragstart', event => event.preventDefault());   // 그림이 따로 끌려 나오지 않게

    return {
      // ‹ › 버튼: 손가락으로 넘길 때와 같은 움직임
      step(dir) {
        end();
        if (isLocked()) return;
        const target = current() + dir;
        if (target < 0 || target >= total()) return;
        begin(dir);
        render(0);
        release(true);
      }
    };
  };
})();
