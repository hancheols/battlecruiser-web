// 엔딩: 황금첨탑 5관문 '작별' 장면이 끝나면 한 번만 자동으로 나온다(기록은 이야기 저장 n5EndingSeen).
// 그림 5장 + 자막(약 41초) → ① 검게 어두워짐 → ② To be continued → ③ TimesWitch 로고와 감사 인사.
// 건너뛰기는 없다. 음악은 멈추지 않고 이어지며(곡이 끝나면 첫 타격부터 다시), 감사 화면에서 화면을 누르면 음악과 함께 닫힌다.
// 다시 보기: 타이틀의 '엔딩 보기'(window.playGameEnding).
(() => {
  'use strict';
  const MUSIC_SRC = 'sound/ending_movie_ending.mp3';
  const MUSIC_START = 38.71; // 곡의 가장 큰 '쿵+띵' 타격 바로 앞 틈
  const MUSIC_LEVEL = .8;
  const PROFILE_KEY = 'starfleet-commander-profile-v1';
  const SCENES = [
    ['city', 7500, '수도를 가두던 돔이 걷히고,\n하늘이 다시 열렸다.'],
    ['photo', 8200, '거짓은 걷히고,\n이름들은 제자리로 돌아왔다.'],
    ['stay', 7800, '한 사람은 남아\n두 세계를 잇고,'],
    ['depart', 8500, '한 사람은 다시\n별의 바다로 떠났다.', 'top'],
    ['volkov', 9000, '그러나 어둠 너머,\n전쟁은 아직 끝나지 않았다.']
  ];
  let root = null, timers = [], music = null, tapReady = false, fromTitle = false, closing = false, onClosed = null;
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const heroIsJake = () => { try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null')?.character !== 'Donna'; } catch { return true; } };

  function fadeMusic(to, seconds, done) {
    if (!music) return done?.();
    clearInterval(music.__fade);
    const from = music.volume, began = performance.now();
    music.__fade = setInterval(() => {
      const ratio = Math.min(1, (performance.now() - began) / (seconds * 1000));
      music.volume = Math.max(0, Math.min(1, from + (to - from) * ratio));
      if (ratio >= 1) { clearInterval(music.__fade); done?.(); }
    }, 40);
  }

  function startMusic() {
    music = window.createGameAudio ? window.createGameAudio(MUSIC_SRC, 'music') : new Audio(MUSIC_SRC);
    music.preload = 'auto';
    music.volume = 0;
    const begin = () => {
      try { music.currentTime = MUSIC_START; } catch {}
      music.play().catch(() => {});
      fadeMusic(MUSIC_LEVEL, .015);
    };
    if (music.readyState >= 1) begin(); else music.addEventListener('loadedmetadata', begin, { once: true });
    // 감사 화면에서 오래 머물러도 음악이 끊기지 않게, 곡이 끝나면 첫 타격부터 다시.
    music.addEventListener('ended', () => { if (!root || closing) return; try { music.currentTime = MUSIC_START; } catch {} music.play().catch(() => {}); });
  }

  const LOGO = `<svg class="ge-mark" viewBox="0 0 100 100" aria-hidden="true">
      <defs><linearGradient id="ge-g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef4ff"/><stop offset=".55" stop-color="#a685ff"/><stop offset="1" stop-color="#ffe6a8"/></linearGradient></defs>
      <circle cx="50" cy="50" r="45" fill="none" stroke="url(#ge-g1)" stroke-width="2"/>
      ${Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6, r1 = i % 3 ? 39 : 36, r2 = 42; return `<line x1="${(50 + Math.sin(a) * r1).toFixed(2)}" y1="${(50 - Math.cos(a) * r1).toFixed(2)}" x2="${(50 + Math.sin(a) * r2).toFixed(2)}" y2="${(50 - Math.cos(a) * r2).toFixed(2)}" stroke="#d9c8ff" stroke-width="${i % 3 ? 1 : 1.8}" stroke-linecap="round" opacity=".85"/>`; }).join('')}
      <path d="M57 24 A27 27 0 1 0 57 76 A31 31 0 0 1 57 24 Z" fill="url(#ge-g1)" opacity=".92"/>
      <path d="M67 33 l1.6 4.4 4.4 1.6 -4.4 1.6 -1.6 4.4 -1.6 -4.4 -4.4 -1.6 4.4 -1.6 z" fill="#ffe6a8"/>
      <g class="ge-hand"><line x1="50" y1="50" x2="50" y2="17" stroke="#ffe6a8" stroke-width="1.4" stroke-linecap="round" opacity=".9"/></g>
      <circle cx="50" cy="50" r="2.4" fill="#ffe6a8"/>
    </svg>`;

  function build() {
    const jake = heroIsJake();
    // 제이크로 플레이하면 도나가 아스만에 남고, 도나로 플레이하면 제이크가 남는다.
    const stay = jake ? ['ending-stay-donna.webp', '아스만에 남아 함대를 배웅하는 도나와 아이라'] : ['ending-stay-jake.webp', '아스만에 남아 함대를 배웅하는 제이크와 아이라'];
    const el = document.createElement('div');
    el.id = 'game-ending';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', '엔딩');
    el.innerHTML = `<div class="ge-stage">
      <div class="ge-scene ge-city"><img src="golden-spire-nodome.webp" alt="돔이 걷힌 아스만 수도"><img class="ge-dome" src="golden-spire-bg.webp" alt=""></div>
      <div class="ge-scene ge-photo"><figure><img src="ending-friends.webp?v=20261217-1" alt="세 친구의 옛 사진"><figcaption>한성민 · 레온 · 유키히사</figcaption></figure></div>
      <div class="ge-scene ge-stay"><img src="${stay[0]}" alt="${stay[1]}"></div>
      <div class="ge-scene ge-depart"><img src="ending-fleet.webp" alt="구름바다를 뚫고 우주로 오르는 함대"></div>
      <div class="ge-scene ge-volkov"><img src="ending-volkov.webp" alt="함대를 등지고 선 볼코프"></div>
      <p class="ge-sub" aria-live="polite"></p>
      <i class="ge-black" aria-hidden="true"></i>
      <p class="ge-tbc">To be continued</p>
      <div class="ge-thanks">
        <div class="ge-logo" role="img" aria-label="TimesWitch">${LOGO}<p class="ge-word"><b>Times</b><b class="w">Witch</b></p><span class="ge-rule"><i></i></span></div>
        <p class="ge-thank-text">플레이해 주셔서 감사합니다.</p>
        <p class="ge-tap">화면을 누르면 돌아갑니다</p>
      </div>
    </div>`;
    return el;
  }

  function run() {
    const q = selector => root.querySelector(selector), sub = q('.ge-sub');
    let t = 200;
    for (const [name, length, text, position] of SCENES) {
      later(t, () => root.querySelectorAll('.ge-scene').forEach(scene => scene.classList.toggle('on', scene.classList.contains('ge-' + name))));
      later(t + 1700, () => { sub.textContent = text; sub.classList.toggle('ge-top', position === 'top'); sub.classList.add('on'); });
      later(t + length - 700, () => sub.classList.remove('on'));
      t += length;
    }
    later(t, () => q('.ge-black').classList.add('on'));                       // ① 검게 어두워짐(2.5초)
    later(t + 3000, () => q('.ge-tbc').classList.add('on'));                  // ② To be continued
    later(t + 6500, () => q('.ge-tbc').classList.remove('on'));
    later(t + 8000, () => q('.ge-thanks').classList.add('on'));               // ③ 로고와 감사 인사
    later(t + 9600, () => { tapReady = true; });
    later(t + 10800, () => q('.ge-tap').classList.add('on'));
  }

  function close() {
    if (!root || closing) return;
    closing = true;
    tapReady = false;
    timers.forEach(clearTimeout); timers = [];
    fadeMusic(0, 1.1, () => { try { music?.pause(); } catch {} music = null; });
    root.classList.add('closing');
    const finished = root;
    setTimeout(() => {
      finished.remove();
      if (root === finished) root = null;
      closing = false;
      window.__endingActive = false;
      if (fromTitle) window.setTitleMusicPaused?.(false);
      window.dispatchEvent(new Event('ending-state'));
      const after = onClosed; onClosed = null;
      try { after?.(); } catch {}
    }, 1150);
  }

  window.playGameEnding = ({ title = false, onClose = null } = {}) => {
    if (root) return;
    fromTitle = Boolean(title);
    onClosed = typeof onClose === 'function' ? onClose : null;
    window.__endingActive = true;
    window.dispatchEvent(new Event('ending-state')); // 게임 배경음악을 멈춘다
    if (fromTitle) window.setTitleMusicPaused?.(true);
    root = build();
    document.body.append(root);
    void root.offsetWidth;
    root.classList.add('on');
    startMusic();
    // 그림이 다 준비된 뒤 시작한다(느린 연결에서 빈 화면이 지나가지 않게). 최대 4초까지만 기다린다.
    const images = [...root.querySelectorAll('img')].map(image => image.decode().catch(() => {}));
    const opened = root;
    Promise.race([Promise.all(images), new Promise(resolve => setTimeout(resolve, 4000))]).then(() => { if (root === opened && !closing) run(); });
  };

  // 엔딩 중에는 화면 아래의 다른 버튼이 눌리지 않게 막고, 감사 화면에서 누르면 닫는다.
  // 다른 화면의 클릭 처리보다 먼저 받도록 일찍 등록한다.
  const swallow = event => {
    if (!root) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    if (event.type === 'click' && tapReady) close();
  };
  window.addEventListener('click', swallow, true);
  window.addEventListener('touchend', event => { if (root) event.stopImmediatePropagation(); }, true);
})();
