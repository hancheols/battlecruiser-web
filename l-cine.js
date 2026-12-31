// L급 획득 연출의 앞부분(탐지 화면)과 소리.
// 검은 함선 실루엣이 오른쪽에서 왼쪽으로 2초 동안 지나가고, 탐지음이 세 번 울리는 동안 색이 파랑 → 금색 → 붉은색으로 바뀐 뒤 섬광으로 이어진다.
// 섬광부터의 진행(공개 → 글자 → 카드)은 command-deck.js 의 acq-cine 가 맡는다.
// 소리: 탐지음은 Pixabay "Detector"(freesound_community)의 2초 구간, 섬광음은 Pixabay "Energy Beam Blast (5)"(Yodguard)만 낸다.
(() => {
  'use strict';
  // 그림마다 앞코 방향이 달라서, 실루엣의 앞코가 왼쪽을 향하도록 좌우 뒤집기(flip)와 회전 각도(rot, 도)를 정해 둔다.
  // 새 L급 함선을 추가하면 여기에 한 줄 넣는다. 없으면 그림 그대로 지나간다.
  const HEADING = {
    'gungnir-codex.png': { rot: 54 },
    'dreadnought-nimitz-codex.png': { rot: 19 },
    'dreadnought-angela-codex.png': { rot: 3 },
    'yamato-codex.webp': { rot: 24 },
    'battlecruiser-assault-turtle-ship-codex.png': { rot: 11 },
    'lionheart-codex.png': { rot: 22, flip: true },
    'varyag-codex.png': { rot: 7 },
    'destroyer-planet-destroyer-codex.png': { rot: 21 },
    'destroyer-su-panokseon-codex.png': { rot: 16, flip: true },
    'frigate-bangpaeseon-codex.png': { rot: 23, flip: true }
  };
  const BEEPS = [[10, '#6fe3ff'], [690, '#ffd25e'], [1380, '#ff4d6d']];   // 탐지음이 울리는 시각(ms)과 색
  const DURATION = 2000;                                                     // 이 시각에 섬광
  const CLOSEUP = 2400;                                                      // 섬광 뒤 함선 일부를 크게 비추며 훑는 시간(12/31 테스터 의견)

  const cache = new Map();
  const fileName = src => String(src || '').split('?')[0].split('/').pop();

  // 그림에서 실제 함선이 있는 영역(투명한 여백 제외)
  function opaqueBox(canvas) {
    const { width, height } = canvas, data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
    let x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    return x1 < x0 ? { x: 0, y: 0, w: width, h: height } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  function crop(source, box) {
    const canvas = document.createElement('canvas');
    canvas.width = box.w;
    canvas.height = box.h;
    canvas.getContext('2d').drawImage(source, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
    return canvas;
  }
  function copy(source) { return crop(source, { x: 0, y: 0, w: source.width, h: source.height }); }

  // 한 함선의 두 가지 그림을 만든다: art(여백을 잘라 크게 보여 줄 원본), shadow(앞코가 왼쪽인 검은 실루엣)
  function build(image, src) {
    const scale = Math.min(1, 760 / Math.max(image.naturalWidth, image.naturalHeight));
    const base = document.createElement('canvas');
    base.width = Math.max(1, Math.round(image.naturalWidth * scale));
    base.height = Math.max(1, Math.round(image.naturalHeight * scale));
    base.getContext('2d').drawImage(image, 0, 0, base.width, base.height);
    const art = crop(base, opaqueBox(base));
    const heading = HEADING[fileName(src)] || { rot: 0 };
    const side = Math.ceil(Math.hypot(art.width, art.height)) + 4;
    const turned = document.createElement('canvas');
    turned.width = side;
    turned.height = side;
    const pen = turned.getContext('2d');
    pen.translate(side / 2, side / 2);
    pen.rotate(heading.rot * Math.PI / 180);
    if (heading.flip) pen.scale(-1, 1);
    pen.drawImage(art, -art.width / 2, -art.height / 2);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.globalCompositeOperation = 'source-in';
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, side, side);
    return { art, shadow: crop(turned, opaqueBox(turned)) };
  }

  // 탐색을 시작할 때 미리 불러 두면, 연출이 시작되는 순간 바로 보인다.
  function prepare(src) {
    if (!src) return Promise.resolve(null);
    if (!cache.has(src)) {
      const entry = { ready: null };
      entry.promise = new Promise(resolve => {
        const image = new Image();
        image.onload = () => { try { entry.ready = build(image, src); } catch { entry.ready = null; } resolve(entry.ready); };
        image.onerror = () => resolve(null);
        image.src = src;
      });
      cache.set(src, entry);
    }
    return cache.get(src).promise;
  }
  const whenReady = (src, use) => {
    const ready = cache.get(src)?.ready;
    if (ready) use(ready);
    else prepare(src).then(result => { if (result) use(result); });
  };

  const markup = () => '<div class="lc-scan"><i class="lc-glow"></i><i class="lc-grid"></i><i class="lc-ping"></i><i class="lc-line"></i><div class="lc-pass"><i class="lc-trail"></i></div><div class="lc-dots"><b></b><b></b><b></b></div></div>';

  // cine: .acq-cine-l 요소(화면에 붙은 뒤에 부른다). at(ms, fn): command-deck.js 의 시간 예약(건너뛰면 함께 취소된다).
  function mount(cine, src, at) {
    const width = cine.clientWidth || 360, height = cine.clientHeight || 640;
    cine.querySelector('.acq-cine-flash')?.insertAdjacentHTML('beforebegin', markup() + '<i class="lc-fog"></i>');
    const scan = cine.querySelector('.lc-scan'), pass = cine.querySelector('.lc-pass'), ping = cine.querySelector('.lc-ping');
    const dots = cine.querySelectorAll('.lc-dots b');
    scan.style.setProperty('--lw', `${width}px`);
    whenReady(src, ({ art, shadow }) => {
      if (!cine.isConnected) return;
      // 지나가는 실루엣: 화면 폭의 92%, 높이는 화면의 30%를 넘지 않게
      const fit = Math.min(width * .92 / shadow.width, height * .3 / shadow.height);
      const w = Math.round(shadow.width * fit), h = Math.round(shadow.height * fit);
      const silhouette = copy(shadow);
      silhouette.className = 'lc-shadow';
      silhouette.style.cssText = `width:${w}px;height:${h}px;left:${-w / 2}px;top:${-h / 2}px`;
      pass.style.setProperty('--sw', `${w}px`);
      pass.querySelector('.lc-trail').style.left = `${Math.round(w * .36)}px`;
      pass.append(silhouette);
      pass.classList.add('go');
      // 근접 공개용 그림: 섬광 뒤 함선 일부를 크게 비추며 천천히 훑는다(어둠 속에서 서서히 밝아진다).
      const closeup = copy(art);
      closeup.className = 'lc-closeup';
      cine.querySelector('.lc-fog')?.before(closeup);
      // 섬광 뒤의 큰 실루엣과 컬러 공개: 여백을 자른 그림으로 바꿔 어떤 함선이든 크게 보인다.
      for (const part of ['acq-cine-sil', 'acq-cine-col']) {
        const old = cine.querySelector(`.${part}`);
        if (!old) continue;
        const big = copy(art);
        big.className = part;
        old.replaceWith(big);
      }
    });
    BEEPS.forEach(([ms, color], i) => at(ms, () => {
      scan.style.setProperty('--scan', color);
      if (dots[i]) { dots[i].style.setProperty('--c', color); dots[i].classList.add('on'); }
      ping.classList.remove('go');
      void ping.offsetWidth;
      ping.classList.add('go');
    }));
  }

  // ── 소리 ──────────────────────────────────────────────────────────────
  const load = (file, volume) => {
    if (!window.createGameAudio) return null;
    const audio = window.createGameAudio(file);
    audio.preload = 'auto';
    audio.volume = volume;
    return audio;
  };
  const detector = load('sound/ship-detector.wav?v=20261130-1', 1);
  const beam = load('sound/energy-beam-blast.mp3?v=20261130-1', .95);
  const start = (audio, from) => { if (!audio) return; try { audio.currentTime = from; audio.play()?.catch?.(() => {}); } catch { /* 소리는 선택 사항이다. */ } };
  const stop = audio => { try { audio?.pause(); } catch { /* 이미 멈춤 */ } };

  const sound = {
    detect() { start(detector, 0); },                        // 탐지 화면 시작
    burst() { stop(detector); start(beam, .18); },           // 섬광: 빔 폭발음(파일 앞 빈 구간 0.18초는 건너뛴다)
    stop() { stop(detector); stop(beam); }
  };

  window.LCine = { prepare, mount, sound, DURATION, CLOSEUP, HEADING };
})();
