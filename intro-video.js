// 앱을 열면 타이틀 화면 앞에 인트로 영상(15초 영상을 0.7배속으로 약 21.5초)을 보여 준다.
// - 영상은 가로(16:9)라서 세로 화면 가운데에 "시네마 창"으로 띄우고, 아래 자막 띠는 잘라 낸 뒤 자막은 게임이 직접 그린다.
// - 영상은 확대하지 않고 화면 폭에 맞춰 보여 주며, 위아래 빈 공간은 같은 영상을 흐리게 키운 배경으로 채운다.
// - 음악은 sound/intro.mp3 를 영상과 함께 틀고, 타이틀에서 '게임 시작'을 누를 때까지 반복한 뒤 서서히 줄인다. 게임 설정의 음악 켜기/볼륨을 따른다.
// - 오른쪽 위 '건너뛰기'로 언제든 넘길 수 있고, 끝나면 타이틀 화면이 나타난다. 주소에 ?nointro 가 있으면 건너뛴다(테스트용).
// - 영상은 처음 실행할 때 한 번만 자동으로 나온다(끝까지 보거나 건너뛰면 본 것으로 기록). 이후에는 타이틀 음악만 나오고,
//   타이틀의 '오프닝 보기' 버튼(window.playIntroVideo)으로 다시 볼 수 있다.
(() => {
  'use strict';
  if (/[?&]nointro\b/.test(location.search)) return;

  const VIDEO_SRC = 'intro-cinematic.mp4';
  const MUSIC_SRC = 'sound/intro.mp3';
  const RATE = .7;               // 재생 배속
  const TITLE_HOLD = 2200;       // 영상이 끝난 뒤 제목 카드를 더 보여 주는 시간(ms)
  const MUSIC_LEVEL = .8;
  const VISIBLE_RATIO = 596 / 720; // 영상 아래쪽 자막 띠를 잘라 낸 뒤 보이는 높이 비율
  const LOOP_FADE = 1.6;         // 곡 끝에서 처음으로 돌아갈 때 겹쳐 흐르는 시간(초)
  // 영상 원본에는 장면이 바뀔 때 옆 장면 그림이 가장자리에 잠깐 비치는 구간이 있다(0.1초 간격, 1280px 기준 폭).
  // 그 폭만큼 영상을 오른쪽 기준으로 살짝 키워 현재 장면 그림만 보이게 한다(장면이 이미 천천히 움직이는 영상이라 어색하지 않다).
  const LEFT_SLIVER = [0,0,0,0,0,0,0,0,0,0,0,0,0,24,22,20,18,16,12,10,6,4,10,6,4,54,54,52,50,48,44,42,40,36,32,28,24,20,90,88,86,86,84,82,80,80,78,76,74,72,68,66,64,60,58,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,32,32,30,28,26,22,20,18,14,10,6,4,0,66,64,64,62,60,58,54,52,52,48,46,44,40,36,34,90,88,86,86,84,82,80,78,76,72,70,68,64,60,58];
  const CUT_MARGIN = 8;
  // [시작 초, 자막]. 마지막 줄은 제목 카드로 크게 보여 준다.
  const LINES = [
    [0, '우리가 살고 있는 아름다운 지구,'],
    [1.5, '그리고 지구가 살고 있는 신비로운 태양계.'],
    [3, '우리는 삶의 터전인 이곳을 지켜내기 위해\n많은 어려움을 이겨냈다.'],
    [4.5, '강력한 적으로부터 맞서 지켜낸\n‘태양계 수호 대전’이 끝난 지 20년,'],
    [6, '그날의 전쟁 영웅들은\n하나둘 스러져 갔지만'],
    [7.5, '우리는 여전히 이곳을 지켜내고 있다.'],
    [9, '날마다 새로운 전사들이'],
    [10.5, '곳곳의 전선으로 나아가던 어느 날…'],
    [12, '새로운 전쟁의 그림자가\n다시 나타나고…'],
    [13.5, '그리고, 그 중심에 우리가 있다.'],
    [14.7, '다시 시작될 태양계의 운명', 'title']
  ];

  const SEEN_KEY = 'starfleet-intro-seen-v1';
  const wasSeen = () => { try { return Boolean(localStorage.getItem(SEEN_KEY)); } catch { return false; } };
  const markSeen = () => {
    if (wasSeen()) return;
    try { localStorage.setItem(SEEN_KEY, JSON.stringify({ seenAt: new Date().toISOString() })); } catch {}
    window.dispatchEvent(new Event('intro-seen'));
  };
  window.introVideoSeen = wasSeen;

  // 타이틀 음악 단계: 게임 시작을 누를 때까지 메인 BGM 대신 인트로 음악이 흐른다(영상을 보든 안 보든).
  window.__introActive = true;
  let video = null, soundHint = null;

  // ───────── 음악 ─────────
  // 곡이 끝나기 전에 같은 곡을 한 겹 더 시작해 겹쳐 흐르게 하면 처음으로 돌아가는 이음새가 덜 튄다.
  const layers = new Set();
  let started = false;      // 음악을 한 번이라도 시작했는지
  let musicStopped = false; // 게임 시작으로 음악을 마쳤는지
  let loopTimer = 0;
  function fadeAudio(audio, to, seconds, done) {
    clearInterval(audio.__fade);
    const from = audio.volume;
    const began = performance.now();
    audio.__fade = setInterval(() => {
      const ratio = Math.min(1, (performance.now() - began) / (seconds * 1000));
      audio.volume = Math.max(0, Math.min(1, from + (to - from) * ratio));
      if (ratio >= 1) { clearInterval(audio.__fade); done?.(); }
    }, 40);
  }

  function startLayer(offset = 0, fadeIn = 1.2) {
    // 게임 설정(음악 켜기/볼륨)을 따르는 오디오로 만든다.
    const audio = window.createGameAudio ? window.createGameAudio(MUSIC_SRC, 'music') : new Audio(MUSIC_SRC);
    audio.loop = false;
    audio.volume = 0;
    if (offset > .3) audio.addEventListener('loadedmetadata', () => { try { audio.currentTime = offset; } catch {} }, { once: true });
    layers.add(audio);
    const attempt = audio.play();
    // 1/1: 음악이 실제로 켜지기 전에 '게임 시작'을 누르면(불러오는 사이) 켜진 뒤 다시 커져 전투·메인 음악과 겹쳤다. 이미 마친 뒤라면 바로 멈춘다.
    const ok = () => { if (musicStopped) { try { audio.pause(); } catch {} layers.delete(audio); return; } if (soundHint) soundHint.hidden = true; fadeAudio(audio, MUSIC_LEVEL, fadeIn); };
    if (attempt?.then) attempt.then(ok).catch(() => { layers.delete(audio); started = false; if (soundHint) soundHint.hidden = false; });
    else ok();
    audio.addEventListener('ended', () => layers.delete(audio));
    return audio;
  }

  function ensureMusic() {
    if (started || musicStopped) return;
    started = true;
    // 영상이 이미 흐른 뒤에 시작하면 그 시간만큼 건너뛴다.
    startLayer((video?.currentTime || 0) / RATE);
    loopTimer = setInterval(() => {
      if (musicStopped) return;
      const newest = [...layers].pop();
      if (!newest || !Number.isFinite(newest.duration) || newest.paused) return;
      if (newest.duration - newest.currentTime <= LOOP_FADE && !newest.__looped) {
        newest.__looped = true;
        fadeAudio(newest, 0, LOOP_FADE, () => { try { newest.pause(); } catch {} layers.delete(newest); });
        startLayer(0, LOOP_FADE);
      }
    }, 200);
  }

  // 타이틀에서 '게임 시작'을 누르면 음악을 서서히 줄이고, 메인 BGM이 이어서 나오게 한다.
  function stopMusic(seconds = 1.5) {
    musicStopped = true;
    clearInterval(loopTimer);
    layers.forEach(audio => fadeAudio(audio, 0, seconds, () => { try { audio.pause(); } catch {} layers.delete(audio); }));
  }

  // 다시보기: 흐르던 음악을 짧게 줄이고, 영상이 시작될 때 처음부터 다시 맞춘다.
  function restartMusic() {
    clearInterval(loopTimer);
    layers.forEach(audio => fadeAudio(audio, 0, .4, () => { try { audio.pause(); } catch {} layers.delete(audio); }));
    started = false;
  }

  function endIntro() {
    stopMusic(1.5);
    window.__introActive = false;
    window.dispatchEvent(new Event('intro-finished'));
  }
  window.addEventListener('title-start', endIntro);

  function openIntro() {
  if (document.getElementById('intro-video')) return;
  const overlay = document.createElement('div');
  overlay.id = 'intro-video';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', '인트로 영상');
  overlay.innerHTML = `
    <canvas class="intro-backdrop" width="72" height="128" aria-hidden="true"></canvas>
    <div class="intro-stage">
      <div class="intro-window"><video playsinline muted preload="auto" src="${VIDEO_SRC}"></video><i class="intro-vignette"></i></div>
      <div class="intro-caption" aria-live="polite"><p></p></div>
    </div>
    <button type="button" class="intro-skip">건너뛰기 <span aria-hidden="true">›</span></button>
    <button type="button" class="intro-sound" hidden>🔊 터치하면 소리가 나옵니다</button>`;
  document.body.append(overlay);

  video = overlay.querySelector('video');
  const caption = overlay.querySelector('.intro-caption p');
  soundHint = overlay.querySelector('.intro-sound');
  const backdrop = overlay.querySelector('.intro-backdrop');
  const backdropContext = backdrop.getContext('2d');
  let lineIndex = -1;
  let finished = false;


  // ───────── 자막 ─────────
  function showLine(index) {
    if (index === lineIndex) return;
    lineIndex = index;
    const line = LINES[index];
    caption.classList.remove('show', 'title');
    if (!line) { caption.textContent = ''; return; }
    caption.textContent = line[1];
    if (line[2]) caption.classList.add(line[2]);
    void caption.offsetWidth;
    caption.classList.add('show');
  }

  // 영상 가운데를 세로 비율로 잘라 작은 캔버스에 그리면 CSS 블러와 함께 흐린 배경이 된다.
  function paintBackdrop() {
    if (video.readyState < 2) return;
    const sourceWidth = video.videoWidth;
    const sourceHeight = video.videoHeight * VISIBLE_RATIO;
    const wanted = backdrop.width / backdrop.height;
    let cropWidth = sourceWidth;
    let cropHeight = sourceWidth / wanted;
    if (cropHeight > sourceHeight) { cropHeight = sourceHeight; cropWidth = sourceHeight * wanted; }
    backdropContext.drawImage(video, (sourceWidth - cropWidth) / 2, (sourceHeight - cropHeight) / 2, cropWidth, cropHeight, 0, 0, backdrop.width, backdrop.height);
  }

  function cropEdges() {
    const position = (video.currentTime || 0) * 10;
    const index = Math.floor(position);
    const here = LEFT_SLIVER[index] || 0;
    const next = LEFT_SLIVER[index + 1] || 0;
    // 같은 장면 안에서는 0.1초 사이를 부드럽게 이어 주고, 장면이 바뀌는 지점(한쪽이 0)은 큰 쪽을 쓴다.
    const sliver = here && next ? here + (next - here) * (position - index) : Math.max(here, next);
    const cut = sliver ? sliver + CUT_MARGIN : 0;
    video.style.transform = cut ? `scale(${(1280 / (1280 - cut)).toFixed(4)})` : 'none';
  }

  function syncCaption() {
    if (finished) return;
    paintBackdrop();
    cropEdges();
    const time = video.currentTime || 0;
    let index = -1;
    LINES.forEach(([start], position) => { if (time >= start) index = position; });
    showLine(index);
    requestAnimationFrame(syncCaption);
  }

  // ───────── 진행 ─────────
  // 끝까지 보았거나 건너뛰었을 때만 본 것으로 기록한다(영상을 못 불러온 경우는 다음 실행 때 다시 보여 준다).
  function finish(seen = false) {
    if (finished) return;
    finished = true;
    if (seen) markSeen();
    overlay.classList.add('leaving');
    setTimeout(() => { overlay.remove(); }, 700);
    try { video.pause(); } catch {}
    window.removeEventListener('click', onSkip, true);
  }


  // 튜토리얼 안내(파라·EVA-9 등)는 문서 단계에서 허용되지 않은 클릭을 모두 막는다. 건너뛰기는 그보다 먼저(창 단계) 받아 처리한다.
  function onSkip(event) {
    if (!event.target.closest?.('#intro-video .intro-skip')) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    finish(true);
  }
  window.addEventListener('click', onSkip, true);
  overlay.addEventListener('click', event => { if (!event.target.closest('.intro-skip')) { event.stopPropagation(); } }, true);
  video.addEventListener('ended', () => setTimeout(() => finish(true), TITLE_HOLD));
  video.addEventListener('error', () => finish());
  video.addEventListener('playing', () => { video.playbackRate = RATE; ensureMusic(); syncCaption(); }, { once: true });

  video.defaultPlaybackRate = RATE;
  video.playbackRate = RATE;
  const play = video.play();
  if (play?.catch) play.catch(() => finish());
  // 영상이 오래 안 뜨면(네트워크 문제 등) 5초 뒤 건너뛴다.
  setTimeout(() => { if (!finished && video.readyState < 2) finish(); }, 5000);
  }

  // 소리가 막혀 있었다면 첫 터치(인트로 중이든 타이틀이든)에서 시작한다.
  const unlockAudio = () => {
    if (musicStopped || window.__introActive === false || window.__endingActive) return;
    if (!started) ensureMusic();
    else layers.forEach(audio => { if (audio.paused && !audio.ended) audio.play().then(() => { if (soundHint) soundHint.hidden = true; }).catch(() => {}); });
  };
  document.addEventListener('pointerdown', unlockAudio, true);

  // 타이틀의 '엔딩 보기': 엔딩 음악이 흐르는 동안 타이틀 음악을 잠시 멈췄다가 다시 튼다.
  window.setTitleMusicPaused = paused => {
    if (musicStopped) return;
    layers.forEach(audio => {
      if (paused) fadeAudio(audio, 0, .5, () => { try { audio.pause(); } catch {} });
      else if (!audio.ended) audio.play().then(() => fadeAudio(audio, MUSIC_LEVEL, 1.2)).catch(() => {});
    });
  };

  // 다시보기(타이틀의 '오프닝 보기'): 음악을 영상에 다시 맞춘다.
  window.playIntroVideo = () => {
    if (musicStopped || document.getElementById('intro-video')) return;
    restartMusic();
    openIntro();
  };

  // 처음 실행할 때만 영상을 자동으로 튼다. 이후에는 타이틀 음악만 시작한다(소리가 막혀 있으면 첫 터치에서).
  if (!wasSeen()) openIntro();
  else ensureMusic();
})();
