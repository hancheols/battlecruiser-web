// 함대 동원령(시제품): 보유한 함선이 종류마다 1척씩 모두 출격해 외계 대함대와 싸우는 이벤트 관문.
// - 출전: 함종(중전함·전투순양함·구축함)별 함선 이름마다, 파견 등으로 묶이지 않은 함선 중 가장 높은 등급·성급 1척.
// - 전투: 캔버스 한 장에 작게 그리는 자동 전투. 기존 전투 엔진(battle-engine.js)은 쓰지 않고 함선 그림 주소만 빌린다.
// - 수치: 함선 내구도·화력은 아레나와 같은 계산(ArenaCore.stats)을 쓴다. 적은 관문 번호로만 강해진다.
// - 진입: 함교 아레나 버튼 아래. 정해진 시간에만 열 예정이며, 시험 기간에는 ALWAYS_OPEN 으로 계속 보인다.
(() => {
  'use strict';
  const ALWAYS_OPEN = true;
  const KEY = 'starfleet-fleet-mobilization-v1';
  const RESEARCH_KEY = 'starfleet-tactical-weapon-research-v1';
  const TYPES = ['dreadnought', 'battlecruiser', 'destroyer'];
  const TYPE_LABEL = { dreadnought: '중전함', battlecruiser: '전투순양함', destroyer: '구축함' };
  const RARITY_ORDER = { L: 4, SSR: 3, SR: 2, R: 1 };
  const RARITY_COLOR = { L: '#ffcf5a', SSR: '#d58bff', SR: '#5fb8ff', R: '#9fb2c8' };
  // 함종 특성: 중전함은 받는 피해 감소, 전투순양함은 주변 적 편대에 범위 피해, 구축함은 긴 사거리.
  const TRAITS = {
    dreadnought: { taken: .75, splash: 0, range: .36 },
    battlecruiser: { taken: 1, splash: .35, range: .44 },
    destroyer: { taken: 1, splash: 0, range: .54 }
  };
  // 적 사거리는 모두 아군 중전함 사거리(.36)보다 짧게 둔다(적이 사거리 밖에서 일방적으로 쏘지 못하게).
  // 적 편대 종류: 개체 내구도·개체 화력은 관문 1 기준이고, 관문마다 GROWTH 배씩 강해진다.
  const SQUADS = {
    gasimon: { label: '가시몬 편대', image: 'enemy-gasimon.png', hp: 900, dps: 26, range: .28, speed: .05, count: [6, 9] },
    jipgemon: { label: '집게몬 돌격대', image: 'enemy-jipgemon.png', hp: 1500, dps: 60, range: .07, speed: .08, count: [5, 8] },
    dokchimmon: { label: '독침몬 무리', image: 'enemy-dokchimmon.png', hp: 700, dps: 34, range: .26, speed: .055, count: [6, 10] },
    suicidemon: { label: '자폭몬 떼', image: 'enemy-suicide-monster.png', hp: 600, dps: 0, burst: 900, range: .03, speed: .12, count: [4, 7] }
  };
  const COMMANDER = { label: '외계 지휘함', image: 'enemy-red-overlord.png', hp: 60000, dps: 420, range: .3, speed: .03 };
  const GROWTH = 1.32;
  const TIME_LIMIT = 120;
  const REFIT_USES = 1;
  const ALLY_LINES = ['전 함대, 사격 개시!', '간격 유지! 대열을 무너뜨리지 마라!', '적 편대 접근 중!', '포탑 과열, 조금만 버텨!', '측면을 노린다, 집중 사격!', '여기서 물러서면 안 된다!', '탄막을 두껍게 깔아!', '지원 사격 들어간다!'];
  const ENEMY_LINES = ['크르르… 인간의 함선이다!', '전부 삼켜라!', '키이익! 포위해!', '먹잇감이 많구나!'];
  const COMMANDER_LINES = ['하찮은 함대로 나를 막겠다고?', '이 별의 주인은 우리다!'];

  const esc = text => String(text ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const num = value => Math.round(Number(value) || 0).toLocaleString('ko-KR');
  const big = value => { const n = Math.max(0, Number(value) || 0); return n >= 1e8 ? `${(n / 1e8).toFixed(n >= 1e9 ? 0 : 1)}억` : n >= 1e4 ? `${Math.floor(n / 1e4).toLocaleString('ko-KR')}만` : num(n); };
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
  const write = data => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {} };
  const readResearch = () => { try { return JSON.parse(localStorage.getItem(RESEARCH_KEY)) || {}; } catch { return {}; } };
  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = list => list[Math.floor(Math.random() * list.length)];

  // ── 출전 함선 ─────────────────────────────────────────────────────────────
  function rosterShips() {
    const research = readResearch();
    const best = new Map();
    (window.getOwnedFleetVariants?.() || []).forEach(ship => {
      if (ship.isFrame || !TYPES.includes(ship.type) || !(Number(ship.copies) > 0)) return;
      const key = `${ship.type}|${ship.name}`, current = best.get(key);
      const score = (RARITY_ORDER[ship.rarity] || 0) * 100 + (Number(ship.stars) || 0);
      if (!current || score > current.score) best.set(key, { ship, score });
    });
    return [...best.values()].map(({ ship }) => {
      const variant = { ...ship, enhancementStars: Number(ship.stars ?? ship.enhancementStars) || 0 };
      let hp = 0, dps = 0;
      try {
        const stats = window.ArenaCore.stats(variant, window.getArenaShipBaseStats(variant), research);
        hp = Number(stats.hp) || 0; dps = Number(stats.dps) || 0;
      } catch {}
      return { name: ship.name, type: ship.type, rarity: ship.rarity, stars: variant.enhancementStars, hp: Math.max(1, hp), dps: Math.max(0, dps), image: window.shipTopViewImage?.(variant) || ship.image || '' };
    }).sort((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || (RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity]) || b.stars - a.stars);
  }

  // ── 관문 구성 ─────────────────────────────────────────────────────────────
  function gatePlan(gate) {
    const scale = Math.pow(GROWTH, gate - 1);
    const waveCount = 4 + Math.min(4, Math.floor((gate - 1) / 2));
    const kinds = gate < 2 ? ['gasimon', 'dokchimmon'] : gate < 4 ? ['gasimon', 'dokchimmon', 'jipgemon'] : Object.keys(SQUADS);
    const waves = [];
    for (let index = 0; index < waveCount; index += 1) {
      const last = index === waveCount - 1, size = 2 + index + Math.floor(gate / 3);
      const squads = [];
      for (let k = 0; k < size; k += 1) {
        const kind = kinds[(index + k) % kinds.length], spec = SQUADS[kind];
        const count = Math.round(rand(spec.count[0], spec.count[1]));
        squads.push({ kind, count });
      }
      waves.push({ at: index === 0 ? 1.5 : 1.5 + index * 11, big: index === Math.floor(waveCount / 2), squads, commander: last });
    }
    const total = waves.reduce((sum, wave) => sum + wave.squads.reduce((s, sq) => s + sq.count, 0) + (wave.commander ? 1 : 0), 0);
    return { gate, scale, waves, total };
  }

  // ── 그림 ──────────────────────────────────────────────────────────────────
  const images = new Map();
  const img = src => { if (!src) return null; if (!images.has(src)) { const image = new Image(); image.src = src; images.set(src, image); } const image = images.get(src); return image.complete && image.naturalWidth ? image : null; };
  const background = 'battle-space-nebula.png';

  // ── 화면 ──────────────────────────────────────────────────────────────────
  let overlay = null, sim = null, frame = 0, lastTime = 0;
  const fontOf = (name, size, weight = 700) => `${weight} ${size}px ${getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'sans-serif'}`;

  function open() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'fm-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', '함대 동원령');
    document.body.append(overlay);
    renderLobby();
  }
  function close() {
    stop();
    overlay?.remove();
    overlay = null;
  }
  function stop() { if (frame) cancelAnimationFrame(frame); frame = 0; sim = null; }

  function renderLobby(note = '') {
    stop();
    const ships = rosterShips(), data = read(), next = (Number(data.cleared) || 0) + 1;
    const gate = Math.min(Math.max(1, Number(data.selected) || next), next);
    const hp = ships.reduce((s, x) => s + x.hp, 0), dps = ships.reduce((s, x) => s + x.dps, 0);
    const byType = TYPES.map(type => ({ type, list: ships.filter(ship => ship.type === type) }));
    overlay.innerHTML = `
      <div class="fm-lobby">
        <div class="fm-head"><button type="button" class="fm-back" data-fm="close" aria-label="함교로 돌아가기">‹</button><div><small>FLEET MOBILIZATION</small><h2>함대 동원령</h2></div></div>
        <p class="fm-lead">보유한 함선이 종류마다 1척씩 모두 출격합니다. 파견 중인 함선은 남은 함선 중 가장 높은 등급이 출전합니다.</p>
        <section class="fm-gate">
          <button type="button" class="fm-gate-step" data-fm="prev" ${gate <= 1 ? 'disabled' : ''} aria-label="이전 관문">‹</button>
          <div><small>관문</small><b>제 ${gate} 관문</b><em>${gate <= (Number(data.cleared) || 0) ? '돌파 완료' : '미돌파'}</em></div>
          <button type="button" class="fm-gate-step" data-fm="next" ${gate >= next ? 'disabled' : ''} aria-label="다음 관문">›</button>
        </section>
        <section class="fm-sum"><span>출전 함선<b>${num(ships.length)}척</b></span><span>함대 총 내구도<b>${big(hp)}</b></span><span>함대 총 화력<b>${big(dps)}</b></span></section>
        <div class="fm-roster">${byType.map(({ type, list }) => `<section><h3>${TYPE_LABEL[type]} <small>${list.length}척</small></h3><div class="fm-chips">${list.map(ship => `<span class="fm-chip" style="--rc:${RARITY_COLOR[ship.rarity]}"><b>${esc(ship.name)}</b><small>${esc(ship.rarity)} · ${ship.stars}성</small></span>`).join('') || '<span class="fm-none">보유 함선이 없습니다.</span>'}</div></section>`).join('')}</div>
        ${note ? `<p class="fm-note">${esc(note)}</p>` : ''}
        <p class="fm-note">시험 운영 중에는 관문 보상이 없습니다.</p>
        <button type="button" class="fm-launch" data-fm="launch" ${ships.length ? '' : 'disabled'}><span>동원령 발령</span><small>제 ${gate} 관문 출격</small></button>
      </div>`;
    overlay.onclick = event => {
      const action = event.target.closest('[data-fm]')?.dataset.fm;
      if (!action) return;
      const state = read();
      if (action === 'close') close();
      else if (action === 'prev' || action === 'next') { state.selected = Math.min(next, Math.max(1, gate + (action === 'next' ? 1 : -1))); write(state); renderLobby(); }
      else if (action === 'launch') startBattle(gate, ships);
    };
  }

  // ── 전투 ──────────────────────────────────────────────────────────────────
  function startBattle(gate, ships) {
    overlay.innerHTML = `
      <div class="fm-battle">
        <div class="fm-bar">
          <div class="fm-meter fm-ally-meter"><i></i><span data-fm-ally></span></div>
          <div class="fm-title"><small>함대 동원령</small><b>제 ${gate} 관문</b></div>
          <div class="fm-meter fm-enemy-meter"><i></i><span data-fm-enemy></span></div>
        </div>
        <div class="fm-stage"><canvas></canvas><div class="fm-announce" aria-live="polite"></div></div>
        <div class="fm-foot">
          <button type="button" class="fm-speed" data-fm="speed">1x</button>
          <button type="button" class="fm-refit" data-fm="refit"><b>함대 재정비</b><small data-fm-refit></small></button>
          <button type="button" class="fm-skip" data-fm="skip">결과 보기</button>
          <span class="fm-status">출격 중<i>.</i><i>.</i><i>.</i></span>
        </div>
      </div>`;
    const canvas = overlay.querySelector('canvas');
    sim = createSim(gate, ships, canvas);
    overlay.onclick = event => {
      const action = event.target.closest('[data-fm]')?.dataset.fm;
      if (!action || !sim) return;
      if (action === 'speed') { sim.speed = sim.speed === 1 ? 2 : 1; event.target.closest('button').textContent = `${sim.speed}x`; }
      else if (action === 'refit') refit(sim);
      else if (action === 'skip') { skip(sim); }
      else if (action === 'result') renderLobby();
    };
    lastTime = performance.now();
    const loop = now => {
      if (!sim) return;
      const dt = Math.min(.05, (now - lastTime) / 1000) * sim.speed;
      lastTime = now;
      step(sim, dt);
      draw(sim);
      if (sim.over) { finish(sim); return; }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
  }

  function layout(sim) {
    const canvas = sim.canvas, rect = canvas.parentElement.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, rect.width), h = Math.max(1, rect.height);
    if (sim.w !== w || sim.h !== h) {
      sim.w = w; sim.h = h; sim.dpr = dpr;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    }
  }

  // 함선 배치: 중전함 앞줄, 전투순양함 가운데, 구축함 뒷줄(긴 사거리). 한 줄에 8척까지.
  function formation(ships) {
    const rows = [];
    TYPES.forEach(type => {
      const list = ships.filter(ship => ship.type === type);
      for (let i = 0; i < list.length; i += 8) rows.push(list.slice(i, i + 8));
    });
    return ships.map(ship => {
      const rowIndex = rows.findIndex(row => row.includes(ship)), row = rows[rowIndex], col = row.indexOf(ship);
      return { x: .5 + (col - (row.length - 1) / 2) * .115 + (rowIndex % 2 ? .02 : -.02), y: .6 + rowIndex * Math.min(.07, .32 / Math.max(1, rows.length - 1)) };
    });
  }

  function createSim(gate, ships, canvas) {
    const slots = formation(ships);
    const allies = ships.map((ship, index) => ({ ...ship, maxHp: ship.hp, x: slots[index].x, y: slots[index].y, homeY: slots[index].y, dead: false, fire: Math.random() * .6, phase: Math.random() * 6.28, trait: TRAITS[ship.type] }));
    const plan = gatePlan(gate);
    const sim = { gate, canvas, ctx: canvas.getContext('2d'), allies, enemies: [], plan, waveIndex: 0, time: 0, speed: 1, killed: 0, refits: REFIT_USES, tracers: [], booms: [], bubbles: [], bubbleTimer: 2, announce: null, over: false, win: false, reason: '', w: 0, h: 0, dpr: 1 };
    sim.maxHp = allies.reduce((s, a) => s + a.maxHp, 0);
    layout(sim);
    updateHud(sim);
    return sim;
  }

  function spawnWave(sim, wave) {
    const scale = sim.plan.scale;
    wave.squads.forEach((squad, index) => {
      const spec = SQUADS[squad.kind];
      sim.enemies.push({ kind: squad.kind, label: spec.label, image: spec.image, count: squad.count, unitHp: spec.hp * scale, hp: spec.hp * scale * squad.count, maxHp: spec.hp * scale * squad.count, dps: spec.dps * scale, burst: (spec.burst || 0) * scale, range: spec.range, speed: spec.speed, x: .12 + (index % 5) * .19 + rand(-.04, .04), y: -.05 - Math.floor(index / 5) * .09 - rand(0, .04), dead: false, jitter: Math.random() * 6.28 });
    });
    if (wave.commander) {
      sim.enemies.push({ kind: 'commander', label: COMMANDER.label, image: COMMANDER.image, count: 1, unitHp: COMMANDER.hp * scale, hp: COMMANDER.hp * scale, maxHp: COMMANDER.hp * scale, dps: COMMANDER.dps * scale, burst: 0, range: COMMANDER.range, speed: COMMANDER.speed, x: .5, y: -.12, dead: false, jitter: 0, commander: true });
      say(sim, '외계 지휘함 출현', 'boss');
      bubble(sim, sim.enemies[sim.enemies.length - 1], COMMANDER.label, pick(COMMANDER_LINES), true);
    } else if (wave.big) say(sim, '대규모 외계 함대가 몰려오고 있습니다', 'boss');
    else say(sim, `외계 함대 ${sim.waveIndex + 1}차 접근`, '');
  }

  const dist = (a, b, aspect) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  function nearest(from, list, aspect) {
    let best = null, gap = Infinity;
    list.forEach(item => { if (item.dead) return; const d = dist(from, item, aspect); if (d < gap) { gap = d; best = item; } });
    return [best, gap];
  }

  function step(sim, dt) {
    if (sim.over) return;
    sim.time += dt;
    const aspect = sim.w / sim.h || .5;
    const plan = sim.plan;
    while (sim.waveIndex < plan.waves.length && sim.time >= plan.waves[sim.waveIndex].at) { spawnWave(sim, plan.waves[sim.waveIndex]); sim.waveIndex += 1; }
    const liveAllies = sim.allies.filter(a => !a.dead), liveEnemies = sim.enemies.filter(e => !e.dead);
    // 아군 사격
    liveAllies.forEach(ally => {
      const [target, gap] = nearest(ally, liveEnemies, aspect);
      if (!target || gap > ally.trait.range || target.y < -.02) return;
      const damage = ally.dps * dt;
      hitEnemy(sim, target, damage);
      if (ally.trait.splash) liveEnemies.forEach(other => { if (other !== target && !other.dead && dist(other, target, aspect) < .1) hitEnemy(sim, other, damage * ally.trait.splash); });
      ally.fire -= dt;
      if (ally.fire <= 0) { ally.fire = rand(.35, .7); if (sim.tracers.length < 90) sim.tracers.push({ x1: ally.x, y1: ally.y - .015, x2: target.x + rand(-.02, .02), y2: target.y + rand(-.015, .015), life: .14, color: RARITY_COLOR[ally.rarity] }); }
    });
    // 적 이동·공격
    liveEnemies.forEach(enemy => {
      if (enemy.dead) return;
      const [target, gap] = nearest(enemy, liveAllies.filter(a => !a.dead), aspect);
      if (!target) return;
      if (gap > enemy.range) {
        const dx = (target.x - enemy.x) * aspect, dy = target.y - enemy.y, d = Math.hypot(dx, dy) || 1;
        enemy.x += dx / d * enemy.speed * dt / aspect;
        enemy.y += dy / d * enemy.speed * dt;
        return;
      }
      if (enemy.burst) {
        hitAlly(sim, target, enemy.burst * enemy.count);
        sim.booms.push({ x: enemy.x, y: enemy.y, life: .4, size: 1.4 });
        enemy.dead = true; enemy.hp = 0; sim.killed += enemy.count;
        return;
      }
      hitAlly(sim, target, enemy.dps * Math.max(1, enemy.hp / enemy.unitHp) * dt);
      enemy.fire = (enemy.fire || 0) - dt;
      if (enemy.fire <= 0) { enemy.fire = rand(.5, 1); if (sim.tracers.length < 90) sim.tracers.push({ x1: enemy.x, y1: enemy.y, x2: target.x, y2: target.y, life: .12, color: '#ff5a6e' }); }
    });
    // 효과
    sim.tracers = sim.tracers.filter(t => (t.life -= dt) > 0);
    sim.booms = sim.booms.filter(b => (b.life -= dt) > 0);
    sim.bubbles = sim.bubbles.filter(b => (b.life -= dt) > 0);
    if (sim.announce && (sim.announce.life -= dt) <= 0) sim.announce = null;
    sim.bubbleTimer -= dt;
    if (sim.bubbleTimer <= 0) {
      sim.bubbleTimer = rand(2.6, 4.2);
      const enemyTalk = Math.random() < .35 && liveEnemies.length;
      if (enemyTalk) { const e = pick(liveEnemies); bubble(sim, e, e.label, pick(e.commander ? COMMANDER_LINES : ENEMY_LINES), true); }
      else if (liveAllies.length) { const a = pick(liveAllies); bubble(sim, a, a.name, pick(ALLY_LINES), false); }
    }
    // 끝
    const enemiesLeft = sim.enemies.some(e => !e.dead) || sim.waveIndex < plan.waves.length;
    if (!sim.allies.some(a => !a.dead) && sim.refits <= 0) end(sim, false, '함대가 모두 퇴각했습니다.');
    else if (!sim.allies.some(a => !a.dead)) end(sim, false, '함대가 모두 퇴각했습니다.');
    else if (!enemiesLeft) end(sim, true, '외계 대함대를 물리쳤습니다.');
    else if (sim.time >= TIME_LIMIT) end(sim, false, '제한 시간이 끝났습니다.');
    sim.hudTimer = (sim.hudTimer || 0) - dt;
    if (sim.hudTimer <= 0) { sim.hudTimer = .2; updateHud(sim); }
  }

  function hitEnemy(sim, enemy, damage) {
    if (enemy.dead) return;
    const units = hp => Math.max(0, Math.ceil(hp / enemy.unitHp - 1e-6));
    const before = units(enemy.hp);
    enemy.hp -= damage;
    const after = units(enemy.hp);
    if (after < before) { sim.killed += before - after; enemy.count = after; if (sim.booms.length < 40) sim.booms.push({ x: enemy.x + rand(-.03, .03), y: enemy.y + rand(-.02, .02), life: .3, size: enemy.commander ? 2 : .8 }); }
    if (enemy.hp <= 0) { enemy.dead = true; enemy.count = 0; if (enemy.commander) say(sim, '외계 지휘함 격파', 'friendly'); }
  }
  function hitAlly(sim, ally, damage) {
    if (ally.dead) return;
    ally.hp -= damage * ally.trait.taken;
    if (ally.hp <= 0) { ally.hp = 0; ally.dead = true; sim.booms.push({ x: ally.x, y: ally.y, life: .5, size: 1.2 }); say(sim, `${ally.name} 퇴각`, 'danger'); }
  }
  function refit(sim) {
    const down = sim.allies.filter(a => a.dead);
    if (sim.refits <= 0 || !down.length || sim.over) return;
    sim.refits -= 1;
    down.forEach(a => { a.dead = false; a.hp = a.maxHp * .5; });
    say(sim, `함대 재정비 · ${down.length}척 재출격`, 'friendly');
    updateHud(sim);
  }
  function say(sim, text, tone) { sim.announce = { text, tone, life: 2.2 }; }
  function bubble(sim, unit, name, text, enemy) {
    if (sim.bubbles.length >= 2) sim.bubbles.shift();
    sim.bubbles.push({ unit, name, text, enemy, life: 2 });
  }
  function end(sim, win, reason) {
    if (sim.over) return;
    sim.over = true; sim.win = win; sim.reason = reason;
    if (win) { const data = read(); data.cleared = Math.max(Number(data.cleared) || 0, sim.gate); data.selected = Math.min(data.cleared + 1, sim.gate + 1); write(data); }
    updateHud(sim);
  }
  // 결과 보기: 남은 전투를 같은 규칙으로 끝까지 계산한다(재정비는 함대가 절반 넘게 퇴각하면 자동으로 쓴다).
  function skip(sim) {
    let guard = 0;
    while (!sim.over && guard < 20000) {
      if (sim.refits > 0 && sim.allies.filter(a => a.dead).length > sim.allies.length / 2) refit(sim);
      step(sim, .05); guard += 1;
    }
    draw(sim);
  }

  function updateHud(sim) {
    if (!overlay) return;
    const hp = sim.allies.reduce((s, a) => s + Math.max(0, a.hp), 0);
    const allyBar = overlay.querySelector('.fm-meter.fm-ally-meter i'), enemyBar = overlay.querySelector('.fm-meter.fm-enemy-meter i');
    if (allyBar) allyBar.style.width = `${Math.max(0, hp / Math.max(1, sim.maxHp) * 100)}%`;
    if (enemyBar) enemyBar.style.width = `${Math.min(100, sim.killed / Math.max(1, sim.plan.total) * 100)}%`;
    const allyText = overlay.querySelector('[data-fm-ally]'), enemyText = overlay.querySelector('[data-fm-enemy]'), refitText = overlay.querySelector('[data-fm-refit]');
    if (allyText) allyText.textContent = `${big(hp)} / ${big(sim.maxHp)}`;
    if (enemyText) enemyText.textContent = `${num(sim.killed)} / ${num(sim.plan.total)}`;
    if (refitText) refitText.textContent = `${sim.refits}회 남음`;
    const refitButton = overlay.querySelector('.fm-refit');
    if (refitButton) refitButton.disabled = sim.refits <= 0 || !sim.allies.some(a => a.dead) || sim.over;
    const announce = overlay.querySelector('.fm-announce');
    if (announce) { const text = sim.announce?.text || ''; if (announce.textContent !== text) { announce.textContent = text; announce.dataset.tone = sim.announce?.tone || ''; announce.classList.toggle('show', Boolean(text)); } }
  }

  function draw(sim) {
    layout(sim);
    const { ctx, w, h, dpr } = sim;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = img(background);
    if (bg) { const scale = Math.max(w / bg.naturalWidth, h / bg.naturalHeight); const bw = bg.naturalWidth * scale, bh = bg.naturalHeight * scale; ctx.drawImage(bg, (w - bw) / 2, (h - bh) / 2, bw, bh); ctx.fillStyle = 'rgba(2,6,16,.35)'; ctx.fillRect(0, 0, w, h); }
    else { ctx.fillStyle = '#040915'; ctx.fillRect(0, 0, w, h); }
    const P = (x, y) => [x * w, y * h];
    // 적 편대
    sim.enemies.forEach(enemy => {
      if (enemy.dead) return;
      const [cx, cy] = P(enemy.x, enemy.y);
      const sprite = img(enemy.image);
      if (enemy.commander) {
        const size = Math.min(w * .24, 90);
        if (sprite) ctx.drawImage(sprite, cx - size / 2, cy - size / 2, size, size);
      } else {
        const shown = Math.min(enemy.count, 9), size = 12;
        for (let i = 0; i < shown; i += 1) {
          const angle = enemy.jitter + i * 2.4, r = 5 + (i % 3) * 6;
          const x = cx + Math.cos(angle + sim.time * .8) * r, y = cy + Math.sin(angle + sim.time * .8) * r * .6;
          if (sprite) ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size); else { ctx.fillStyle = '#ff5a6e'; ctx.fillRect(x - 3, y - 3, 6, 6); }
        }
      }
      plate(ctx, cx, cy - (enemy.commander ? 50 : 18), enemy.commander ? enemy.label : `${enemy.label} ${enemy.count}`, '#ff6a7a', enemy.hp / enemy.maxHp);
    });
    // 아군 함선
    sim.allies.forEach(ally => {
      const [cx, cy] = P(ally.x, ally.y + (ally.dead ? 0 : Math.sin(sim.time * 1.6 + ally.phase) * .003));
      ctx.globalAlpha = ally.dead ? .25 : 1;
      const sprite = img(ally.image), size = ally.type === 'dreadnought' ? 20 : ally.type === 'battlecruiser' ? 18 : 16;
      if (sprite) { const ratio = sprite.naturalHeight / sprite.naturalWidth; const sw = ratio > 1 ? size / ratio : size, sh = ratio > 1 ? size : size * ratio; ctx.drawImage(sprite, cx - sw / 2, cy - sh / 2, sw, sh); }
      else { ctx.fillStyle = RARITY_COLOR[ally.rarity]; ctx.beginPath(); ctx.moveTo(cx, cy - 10); ctx.lineTo(cx + 7, cy + 8); ctx.lineTo(cx - 7, cy + 8); ctx.fill(); }
      if (!ally.dead) {
        ctx.fillStyle = 'rgba(160,230,255,.85)';
        for (let i = 0; i < 3; i += 1) { const a = sim.time * 2.2 + ally.phase + i * 2.09; ctx.fillRect(cx + Math.cos(a) * 12 - .75, cy + Math.sin(a) * 7 - .75, 1.5, 1.5); }
      }
      ctx.globalAlpha = 1;
      plate(ctx, cx, cy + 15, ally.name, RARITY_COLOR[ally.rarity], ally.hp / ally.maxHp, true);
    });
    // 탄·폭발
    sim.tracers.forEach(t => { ctx.strokeStyle = t.color; ctx.globalAlpha = Math.min(1, t.life * 8); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(t.x1 * w, t.y1 * h); ctx.lineTo(t.x2 * w, t.y2 * h); ctx.stroke(); });
    ctx.globalAlpha = 1;
    sim.booms.forEach(b => { const r = (1 - b.life / .5) * 14 * b.size + 3; ctx.fillStyle = `rgba(255,${150 + Math.round(b.life * 200)},60,${Math.min(.9, b.life * 2.4)})`; ctx.beginPath(); ctx.arc(b.x * w, b.y * h, r, 0, 6.28); ctx.fill(); });
    // 말풍선
    sim.bubbles.forEach(b => {
      const [ux, uy] = P(b.unit.x, b.unit.y);
      const alpha = Math.min(1, b.life * 3);
      ctx.globalAlpha = alpha;
      ctx.font = fontOf('--font-body', 11, 600);
      const tw = Math.max(ctx.measureText(b.text).width, 60) + 18, bw = Math.min(w - 16, tw), bh = 38;
      const bx = Math.min(w - bw - 8, Math.max(8, ux - bw / 2)), by = Math.max(8, uy - 70);
      ctx.fillStyle = b.enemy ? 'rgba(48,10,20,.88)' : 'rgba(8,24,44,.9)';
      ctx.strokeStyle = b.enemy ? '#ff6a7a' : '#5fd6ff';
      ctx.lineWidth = 1;
      roundRect(ctx, bx, by, bw, bh, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = b.enemy ? '#ffb0b8' : '#9fe6ff'; ctx.font = fontOf('--font-display', 10, 700); ctx.fillText(b.name, bx + 9, by + 14);
      ctx.fillStyle = '#eef6ff'; ctx.font = fontOf('--font-body', 11, 600); ctx.fillText(b.text, bx + 9, by + 30, bw - 16);
      ctx.globalAlpha = 1;
    });
  }
  function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function plate(ctx, cx, cy, text, color, ratio, ally) {
    ctx.font = fontOf('--font-body', 8, 700);
    const tw = ctx.measureText(text).width + 8, x = cx - tw / 2;
    ctx.fillStyle = ally ? 'rgba(6,16,30,.78)' : 'rgba(40,8,16,.78)';
    roundRect(ctx, x, cy - 6, tw, 11, 3); ctx.fill();
    ctx.fillStyle = color; ctx.fillRect(x, cy + 4, tw * Math.max(0, Math.min(1, ratio)), 1.5);
    ctx.fillStyle = '#f1f6ff'; ctx.fillText(text, x + 4, cy + 2.5);
  }

  function finish(sim) {
    frame = 0;
    updateHud(sim);
    const alive = sim.allies.filter(a => !a.dead).length;
    const panel = document.createElement('div');
    panel.className = `fm-result ${sim.win ? 'win' : 'lose'}`;
    panel.innerHTML = `<div><small>${sim.win ? 'GATE CLEAR' : 'MOBILIZATION ENDED'}</small><h3>${sim.win ? '관문 돌파' : '동원 종료'}</h3><p>${esc(sim.reason)}</p>
      <dl><div><dt>격파</dt><dd>${num(sim.killed)} / ${num(sim.plan.total)}</dd></div><div><dt>생존 함선</dt><dd>${num(alive)} / ${num(sim.allies.length)}척</dd></div><div><dt>전투 시간</dt><dd>${Math.round(sim.time)}초</dd></div></dl>
      <button type="button" data-fm="result">${sim.win ? '다음 관문으로' : '편성 화면으로'}</button></div>`;
    overlay.querySelector('.fm-battle')?.append(panel);
    overlay.querySelector('.fm-status')?.replaceChildren(document.createTextNode(sim.win ? '돌파 완료' : '동원 종료'));
    const done = sim;
    overlay.onclick = event => { if (event.target.closest('[data-fm="result"]')) { if (sim === done) sim = null; renderLobby(); } };
  }

  // ── 함교 진입 버튼 ─────────────────────────────────────────────────────────
  // 정해진 시간에만 보이게 할 때는 isOpenNow 에 시간 조건을 넣는다.
  const isOpenNow = () => ALWAYS_OPEN;
  function mountButton() {
    const arena = document.querySelector('#command-deck .arena-menu');
    if (!arena || document.querySelector('#command-deck .mobilization-menu')) return Boolean(arena);
    arena.insertAdjacentHTML('afterend', '<button class="deck-shortcut events mobilization-menu" type="button" aria-label="함대 동원령"><i aria-hidden="true"><svg class="mobilization-icon" viewBox="0 0 48 48"><path d="M24 4 44 14v4L24 10 4 18v-4Z"/><path d="M24 15 40 23v4L24 20 8 27v-4Z"/><path d="M24 26 36 32v4l-12-5-12 5v-4Z"/><circle cx="24" cy="40" r="3"/></svg></i><span>동원령</span></button>');
    const button = document.querySelector('#command-deck .mobilization-menu');
    button.hidden = !isOpenNow();
    button.addEventListener('click', open);
    return true;
  }
  if (!mountButton()) {
    const timer = setInterval(() => { if (mountButton()) clearInterval(timer); }, 500);
    setTimeout(() => clearInterval(timer), 20000);
  }
  window.openFleetMobilization = open;
  window.FleetMobilization = { open, close, rosterShips, gatePlan, current: () => sim };
})();
