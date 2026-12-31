// 함대 동원령(시제품): 보유한 함선이 종류마다 1척씩 모두 출격해 외계 대함대와 싸우는 이벤트 관문.
// - 출전: 함종(중전함·전투순양함·구축함)별 함선 이름마다, 파견 등으로 묶이지 않은 함선 중 가장 높은 등급·성급 1척.
// - 전투: 캔버스 한 장에 작게 그리는 자동 전투. 기존 전투 엔진(battle-engine.js)은 쓰지 않고 함선 그림만 빌린다.
//   스킬 없이 일반 공격만 쓴다. 무기는 모양(연출)만 다르고 피해는 대상 하나에게만 준다.
// - 피해: 그날 입은 피해(퇴각 포함)는 남고, 한국 시간 다음 날 0시에 모두 회복된다.
// - 재정비: 퇴각한 함선은 편성 화면에서 토륨(R 10·SR 15·SSR 20·L 30)으로 함선마다 하루 1회 다시 출전시킬 수 있다.
// - 보급 카드: 그날 처음 돌파한 관문마다 3장 중 1장을 고른다(효과는 다음 날 0시까지).
// - 수치: 함선 내구도·화력은 아레나와 같은 계산(ArenaCore.stats)을 쓴다. 적은 관문 번호로만 강해진다.
// - 진입: 함교 아레나 버튼 아래. 한국 시간 금·토·일요일에만 열린다(OPEN_DAYS).
(() => {
  'use strict';
  const OPEN_DAYS = [5, 6, 0]; // 금·토·일 (한국 시간 요일, 일요일=0)
  const OPEN_EVERY_DAY = true; // 테스트 기간: 요일 제한 없이 매일 개방. 정식 운영 때 false 로 바꾸면 금·토·일만 열린다.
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
    gasimon: { label: '가시몬 편대', image: 'enemy-gasimon.png', hp: 300, dps: 9.5, range: .28, speed: .05, count: [14, 20] },
    jipgemon: { label: '집게몬 돌격대', image: 'enemy-jipgemon.png', hp: 510, dps: 22, range: .07, speed: .08, count: [10, 16] },
    dokchimmon: { label: '독침몬 무리', image: 'enemy-dokchimmon.png', hp: 235, dps: 12, range: .26, speed: .055, count: [14, 22] },
    suicidemon: { label: '자폭몬 떼', image: 'enemy-suicide-monster.png', hp: 220, dps: 0, burst: 340, range: .03, speed: .12, count: [8, 14] }
  };
  const COMMANDER = { label: '외계 지휘함', image: 'enemy-red-overlord.png', hp: 40000, dps: 300, range: .3, speed: .03 };
  const GROWTH = 1.32;
  const TIME_LIMIT = 120;
  const REFIT_USES = 1;
  // 퇴각 함선 재정비(편성 화면): 등급별 토륨 비용, 함선마다 하루 1회. 0시(한국 시간)에 내구도 회복과 함께 기회도 초기화된다.
  const SHIP_REFIT_COST = { R: 10, SR: 15, SSR: 20, L: 30 };
  const RESOURCE_KEY = 'starfleet-game-resources-v1';
  // 보급 카드: 그날 처음 돌파한 관문마다 3장 중 1장을 고른다. 효과는 다음 날 0시(한국 시간)까지 유지된다.
  // 일반 15장은 중복 등장 가능, 전설 2장은 하루에 한 번만 등장한다(한 번 손패에 나오면 그날은 다시 나오지 않음).
  const GUARD_CAP = .6; // 적 공격 감소는 합쳐서 최대 60%
  const CARD_KINDS = {
    atk: { label: 'ATTACK', title: '화력 증강' },
    heal: { label: 'REPAIR', title: '긴급 수리' },
    refit: { label: 'RESERVE', title: '예비 함대 투입' },
    guard: { label: 'SHIELD', title: '방어막 강화' },
    spd: { label: 'FIRE CONTROL', title: '사격 통제' },
    legend: { label: 'LEGEND' }
  };
  const CARDS = [
    ...[5, 10, 15].map((v, i) => ({ id: `atk-${v}`, kind: 'atk', tier: i + 1, value: `+${v}%`, desc: `모든 함선의 공격력이 ${v}% 증가합니다.`, atk: v / 100 })),
    ...[10, 20, 30].map((v, i) => ({ id: `heal-${v}`, kind: 'heal', tier: i + 1, value: `${v}%`, desc: `출전 함선의 내구도를 최대치의 ${v}%만큼 회복합니다.`, heal: v / 100 })),
    ...[1, 2, 3].map((v, i) => ({ id: `refit-${v}`, kind: 'refit', tier: i + 1, value: `${v}척`, desc: `퇴각한 함선 ${v}척을 무작위로 재정비합니다.`, refit: v })),
    ...[10, 15, 20].map((v, i) => ({ id: `guard-${v}`, kind: 'guard', tier: i + 1, value: `-${v}%`, desc: `적 공격으로 받는 피해가 ${v}% 감소합니다.`, guard: v / 100 })),
    ...[5, 10, 15].map((v, i) => ({ id: `spd-${v}`, kind: 'spd', tier: i + 1, value: `+${v}%`, desc: `모든 함선의 공격 속도가 ${v}% 증가합니다.`, spd: v / 100 })),
    { id: 'legend-fleet', kind: 'legend', tier: 4, legend: true, title: '전함대 재정비', value: '전 함선', desc: '퇴각한 함선을 모두 재정비하고 모든 함선의 내구도를 전부 회복합니다.', refit: Infinity, heal: 1 },
    { id: 'legend-commander', kind: 'legend', tier: 4, legend: true, title: '전설의 지휘관', value: '+10%', desc: '공격력과 공격 속도가 10% 증가하고, 출전 함선의 내구도를 20% 회복합니다.', atk: .1, spd: .1, heal: .2 }
  ];
  const ICON = (body) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-linejoin="round">${body}</svg>`;
  const CARD_ICONS = {
    atk: ICON('<path d="M24 4l4.6 11.2L40 11l-5.2 10.8L45 27l-11.6 2.2L35 41l-11-6.4L13 41l1.6-11.8L3 27l10.2-5.2L8 11l11.4 4.2Z" fill="currentColor" fill-opacity=".22" stroke-width="2"/><circle cx="24" cy="24" r="6" fill="currentColor"/>'),
    heal: ICON('<path d="M24 4l17 10v20L24 44 7 34V14Z" fill="currentColor" fill-opacity=".16" stroke-width="2"/><path d="M24 14v20M14 24h20" stroke-width="6" stroke-linecap="round"/>'),
    refit: ICON('<path d="M24 5l10 15h-6.5v9h-7v-9H14Z" fill="currentColor" fill-opacity=".28" stroke-width="2"/><path d="M9 35h30M13 41h22" stroke-width="3.2" stroke-linecap="round"/>'),
    guard: ICON('<path d="M24 4l16 6v12c0 10-6.8 17.4-16 22C14.8 39.4 8 32 8 22V10Z" fill="currentColor" fill-opacity=".2" stroke-width="2.2"/><path d="M24 11v26M24 11c5 3 9 4 11 4M24 11c-5 3-9 4-11 4" stroke-width="2.2" stroke-linecap="round"/>'),
    spd: ICON('<path d="M28 3L11 27h11l-4 18 19-26H25Z" fill="currentColor" fill-opacity=".3" stroke-width="2.2"/>'),
    'legend-fleet': ICON('<path d="M24 5l7 15H17Z" fill="currentColor" fill-opacity=".35" stroke-width="2"/><path d="M11 19l6 13H5Z" fill="currentColor" fill-opacity=".25" stroke-width="2"/><path d="M37 19l6 13H31Z" fill="currentColor" fill-opacity=".25" stroke-width="2"/><path d="M6 39h36" stroke-width="3" stroke-linecap="round"/><path d="M24 24v10M19 29h10" stroke-width="3" stroke-linecap="round"/>'),
    'legend-commander': ICON('<path d="M24 5l4.7 9.6 10.6 1.5-7.7 7.5 1.8 10.5-9.4-5-9.4 5 1.8-10.5-7.7-7.5 10.6-1.5Z" fill="currentColor" fill-opacity=".35" stroke-width="2"/><path d="M7 30c2.5 7.5 9 12 17 12s14.5-4.5 17-12" stroke-width="2.4" stroke-linecap="round"/><path d="M11 35l-3 1M37 35l3 1M16 39.5l-2 2.5M32 39.5l2 2.5" stroke-width="2" stroke-linecap="round"/>')
  };
  const ALLY_LINES = ['전 함대, 사격 개시!', '간격 유지! 대열을 무너뜨리지 마라!', '적 편대 접근 중!', '포탑 과열, 조금만 버텨!', '측면을 노린다, 집중 사격!', '여기서 물러서면 안 된다!', '탄막을 두껍게 깔아!', '지원 사격 들어간다!'];
  // 무기 연출: 함선 무기(함선 정보의 무기 칸)마다 탄 모양을 다르게 그린다. cool 은 발사 간격(초).
  // 피해는 함선 화력으로 대상 하나에게만 준다(일반 공격). 무기는 모양만 다르다.
  const WEAPONS = {
    함포: { cool: .55 },
    미사일: { cool: .9 },
    레이저포: { cool: .45 },
    관통레이저: { cool: 1.1 },
    함재기: { cool: 1.4 },
    전기: { cool: .8 }
  };
  // 지휘함 광역 포격: first 초 뒤부터 every 초마다 아군 한 곳을 경고(warn 초) 후 반경 안의 함선 모두에게 damage(관문 배율 적용).
  const COMMANDER_BLAST = { first: 2.5, every: 5, warn: 1.2, radius: .12, damage: 900 };

  const esc = text => String(text ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const num = value => Math.round(Number(value) || 0).toLocaleString('ko-KR');
  const big = value => { const n = Math.max(0, Number(value) || 0); return n >= 1e8 ? `${(n / 1e8).toFixed(n >= 1e9 ? 0 : 1)}억` : n >= 1e4 ? `${Math.floor(n / 1e4).toLocaleString('ko-KR')}만` : num(n); };
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
  const write = data => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {} };
  const readResearch = () => { try { return JSON.parse(localStorage.getItem(RESEARCH_KEY)) || {}; } catch { return {}; } };
  // 한국 시간 날짜(YYYY-MM-DD). 이 날짜가 바뀌면 저장된 피해를 지운다.
  const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const shipKeyOf = ship => `${ship.type}|${ship.name}`;
  const readHull = () => { const data = read(); return data.day === today() && data.hull && typeof data.hull === 'object' ? data.hull : {}; };
  const saveHull = allies => { const data = read(); data.day = today(); data.hull = { ...readHull() }; allies.forEach(a => { data.hull[a.key] = Math.max(0, Math.min(1, Math.round(a.hp / a.maxHp * 1000) / 1000)); }); write(data); };
  // 그날의 동원령 상태(보급 카드 효과·함선별 재정비 사용·카드를 받은 관문). 날짜가 바뀌면 새로 시작한다.
  // 관문 진행: 0시(한국 시간)가 지나면 제 1 관문부터 다시 시작한다. best 는 지금까지 가장 멀리 간 관문(업적용).
  const gateProgress = (data = read()) => data.gateDay === today() ? { cleared: Math.max(0, Number(data.cleared) || 0), selected: Math.max(1, Number(data.selected) || 1) } : { cleared: 0, selected: 1 };
  const bestGate = (data = read()) => Math.max(Number(data.best) || 0, Number(data.cleared) || 0);
  // 관문 돌파 보상: 그날 처음 돌파한 관문마다 한 번 뽑는다(같은 관문을 다시 돌파하면 없음). 확률은 홈페이지 확률 정보 9절과 같게 둔다.
  const GATE_LOOT = [
    { itemId: 'promotionCert', name: '진급 증서', got: '진급 증서 1개를', image: 'icons/promotion-certificate.svg', chance: .02 },
    { itemId: 'captainTicket', name: '훈련티켓', got: '훈련티켓 1장을', image: 'icons/captain-training-ticket.svg', chance: .15 }
  ];
  // 제 10 관문은 그날 처음 돌파하면 뽑기 없이 진급 증서 1개를 반드시 준다.
  const GUARANTEED_CERT_GATE = 10;
  const gateLootFor = gate => gate === GUARANTEED_CERT_GATE ? GATE_LOOT[0] : rollGateLoot();
  const rollGateLoot = () => { let roll = Math.random(); for (const loot of GATE_LOOT) { if (roll < loot.chance) return loot; roll -= loot.chance; } return null; };
  const freshDaily = () => ({ day: today(), atk: 0, spd: 0, guard: 0, refitUsed: {}, gates: [], legendShown: false, picks: [], pending: null });
  const readDaily = (data = read()) => data.daily?.day === today() ? { ...freshDaily(), ...data.daily } : freshDaily();
  const saveDaily = daily => { const data = read(); data.daily = daily; write(data); };
  const resources = () => {
    let balances = window.gameResources;
    if (!balances || typeof balances !== 'object') balances = { gold: 0, thorium: 0 };
    if (!window.__inventoryBalancesHydrated) { try { const saved = JSON.parse(localStorage.getItem(RESOURCE_KEY) || 'null'); if (saved && typeof saved === 'object') Object.assign(balances, saved); } catch {} window.__inventoryBalancesHydrated = true; }
    window.gameResources = balances;
    return balances;
  };
  const spendThorium = cost => {
    const balances = resources();
    if ((Number(balances.thorium) || 0) < cost) return false;
    balances.thorium = (Number(balances.thorium) || 0) - cost;
    try { localStorage.setItem(RESOURCE_KEY, JSON.stringify(balances)); } catch { balances.thorium += cost; return false; }
    window.updateGameResourceHud?.();
    window.dispatchEvent(new Event('game-resources-updated'));
    return true;
  };
  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = list => list[Math.floor(Math.random() * list.length)];

  // ── 출전 함선 ─────────────────────────────────────────────────────────────
  function rosterShips() {
    const research = readResearch(), hull = readHull();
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
      const weapons = ship.type === 'destroyer' && ship.name === '판도라' ? ['미사일', '함포', '레이저포', '전기', '관통레이저'] : String(ship.profile?.[1] || '').split('·').map(value => value.replace(/\s/g, '')).filter(value => WEAPONS[value]);
      const ratio = Object.hasOwn(hull, shipKeyOf(ship)) ? Math.max(0, Math.min(1, Number(hull[shipKeyOf(ship)]) || 0)) : 1;
      return { key: shipKeyOf(ship), ratio, name: ship.name, type: ship.type, rarity: ship.rarity, stars: variant.enhancementStars, hp: Math.max(1, hp), dps: Math.max(0, dps), image: window.shipTopViewImage?.(variant) || ship.image || '', angle: imageAngle(variant), weapons: weapons.length ? weapons : ['함포'] };
    }).sort((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || (RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity]) || b.stars - a.stars);
  }

  // 전투 화면과 같은 방향으로 그리기 위해, 함선 그림에 걸린 CSS 회전(예: 궁니르 180도)을 읽는다.
  let angleHost = null;
  function imageAngle(ship) {
    try {
      const markup = window.shipTopViewMarkup?.(ship);
      if (!markup) return 0;
      if (!angleHost) { angleHost = document.createElement('div'); angleHost.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden;pointer-events:none'; document.body.append(angleHost); }
      angleHost.innerHTML = markup;
      const image = angleHost.querySelector('img'), transform = image ? getComputedStyle(image).transform : 'none';
      angleHost.innerHTML = '';
      const match = /matrix\(([^)]+)\)/.exec(transform || '');
      if (!match) return 0;
      const [a, b] = match[1].split(',').map(Number);
      return Math.atan2(b, a) || 0;
    } catch { return 0; }
  }

  // ── 관문 구성 ─────────────────────────────────────────────────────────────
  function gatePlan(gate) {
    const scale = Math.pow(GROWTH, gate - 1);
    const waveCount = 4 + Math.min(4, Math.floor((gate - 1) / 2));
    const kinds = gate < 2 ? ['gasimon', 'dokchimmon'] : gate < 4 ? ['gasimon', 'dokchimmon', 'jipgemon'] : Object.keys(SQUADS);
    const waves = [];
    for (let index = 0; index < waveCount; index += 1) {
      const last = index === waveCount - 1, size = 3 + Math.round(index * 1.5) + Math.floor(gate / 3);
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
    if (!isOpenNow()) { window.notice?.('함대 동원령은 금·토·일요일(한국 시간)에만 열립니다.'); syncButton(); return; }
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
    const data = read(), daily = readDaily(data);
    if (daily.pending) { renderCards(daily.pending); return; }
    const progress = gateProgress(data), ships = rosterShips(), next = progress.cleared + 1;
    const gate = Math.min(Math.max(1, progress.selected), next);
    const ready = ships.filter(ship => ship.ratio > 0);
    const hp = ships.reduce((s, x) => s + x.hp * x.ratio, 0), maxHp = ships.reduce((s, x) => s + x.hp, 0), dps = ready.reduce((s, x) => s + x.dps, 0) * (1 + daily.atk) * (1 + daily.spd);
    const anyOut = ships.some(ship => ship.ratio <= 0);
    const buffs = [daily.atk && `공격력 +${Math.round(daily.atk * 100)}%`, daily.spd && `공격 속도 +${Math.round(daily.spd * 100)}%`, daily.guard && `적 공격 -${Math.round(Math.min(GUARD_CAP, daily.guard) * 100)}%`].filter(Boolean);
    const chip = ship => {
      if (ship.ratio > 0) return `<span class="fm-chip" style="--rc:${RARITY_COLOR[ship.rarity]}"><b>${esc(ship.name)}</b><small>${esc(ship.rarity)} · ${ship.stars}성${ship.ratio < 1 ? ` · 내구 ${Math.max(1, Math.round(ship.ratio * 100))}%` : ''}</small></span>`;
      const used = Boolean(daily.refitUsed[ship.key]), cost = SHIP_REFIT_COST[ship.rarity] || 10;
      return `<button type="button" class="fm-chip is-out${used ? ' is-used' : ''}" data-fm="refit-ship" data-key="${esc(ship.key)}" ${used ? 'disabled' : ''} style="--rc:${RARITY_COLOR[ship.rarity]}" aria-label="${esc(ship.name)} ${used ? '오늘 재정비를 이미 사용했습니다' : `재정비, 토륨 ${cost}`}"><b>${esc(ship.name)}</b><small>${esc(ship.rarity)} · ${ship.stars}성 · 퇴각</small><em class="fm-refit-tag">${used ? '재정비 사용함' : '재정비'}</em><span class="fm-refit-cost">${used ? '내일 0시 초기화' : `토륨 ${cost}`}</span></button>`;
    };
    const damaged = ships.some(ship => ship.ratio < 1);
    const byType = TYPES.map(type => ({ type, list: ships.filter(ship => ship.type === type) }));
    overlay.innerHTML = `
      <div class="fm-lobby">
        <div class="fm-head"><button type="button" class="fm-back" data-fm="close" aria-label="함교로 돌아가기">‹</button><div><small>FLEET MOBILIZATION</small><h2>함대 동원령</h2></div></div>
        <p class="fm-lead">보유한 함선이 종류마다 1척씩 모두 출격합니다. 파견 중인 함선은 남은 함선 중 가장 높은 등급이 출전합니다.</p>
        <section class="fm-gate">
          <button type="button" class="fm-gate-step" data-fm="prev" ${gate <= 1 ? 'disabled' : ''} aria-label="이전 관문">‹</button>
          <div><small>관문</small><b>제 ${gate} 관문</b><em>${gate <= progress.cleared ? '돌파 완료' : '미돌파'}</em></div>
          <button type="button" class="fm-gate-step" data-fm="next" ${gate >= next ? 'disabled' : ''} aria-label="다음 관문">›</button>
        </section>
        ${buffs.length || daily.picks.length ? `<section class="fm-buffs"><small>오늘의 보급 효과 · 카드 ${daily.picks.length}장</small><div>${(buffs.length ? buffs : ['회복·재정비 카드 사용']).map(text => `<span>${text}</span>`).join('')}</div></section>` : ''}
        <section class="fm-sum"><span>출전 함선<b>${num(ready.length)} / ${num(ships.length)}척</b></span><span>함대 내구도<b>${big(hp)} / ${big(maxHp)}</b></span><span>함대 총 화력<b>${big(dps)}</b></span></section>
        <div class="fm-roster">${byType.map(({ type, list }) => `<section><h3>${TYPE_LABEL[type]} <small>${list.length}척</small></h3><div class="fm-chips">${list.map(chip).join('') || '<span class="fm-none">보유 함선이 없습니다.</span>'}</div></section>`).join('')}</div>
        ${note ? `<p class="fm-note">${esc(note)}</p>` : ''}
        <p class="fm-note">${damaged ? '오늘 입은 피해와 퇴각한 함선은 내일 0시(한국 시간)에 모두 회복됩니다.' : '전투에서 입은 피해는 그날 남고, 다음 날 0시(한국 시간)에 회복됩니다.'}</p>
        ${anyOut ? '<p class="fm-note">퇴각한 함선 칸을 누르면 토륨을 사용해 재정비할 수 있습니다. 재정비는 함선마다 하루 1회입니다.</p>' : ''}
        <p class="fm-note">관문을 돌파할 때마다 보급 카드 3장 중 1장을 고를 수 있습니다. 카드 효과는 다음 날 0시(한국 시간)까지 유지됩니다.</p>
        <p class="fm-note">관문은 매일 0시(한국 시간)에 제 1 관문부터 다시 시작하며, 관문 돌파 보상도 다시 받을 수 있습니다.</p>
        ${ships.length && !ready.length ? '<p class="fm-note">출전할 수 있는 함선이 없습니다. 내일 0시에 다시 출격할 수 있습니다.</p>' : ''}
        <p class="fm-note">그날 처음 돌파한 관문마다 2% 확률로 진급 증서 1개, 15% 확률로 훈련티켓 1장을 받습니다. 제 10 관문을 돌파하면 진급 증서 1개를 반드시 받습니다.</p>
        <button type="button" class="fm-launch" data-fm="launch" ${ready.length ? '' : 'disabled'}><span>동원령 발령</span><small>제 ${gate} 관문 출격</small></button>
      </div>`;
    overlay.onclick = event => {
      const button = event.target.closest('[data-fm]'), action = button?.dataset.fm;
      if (!action) return;
      const state = read();
      if (action === 'refit-ship') askRefit(ships.find(ship => ship.key === button.dataset.key));
      else if (action === 'refit-no') overlay.querySelector('.fm-confirm')?.remove();
      else if (action === 'refit-yes') doRefit(button.dataset.key);
      else if (action === 'close') close();
      else if (action === 'prev' || action === 'next') { const progress = gateProgress(state); state.best = bestGate(state); state.cleared = progress.cleared; state.gateDay = today(); state.selected = Math.min(progress.cleared + 1, Math.max(1, gate + (action === 'next' ? 1 : -1))); write(state); renderLobby(); }
      else if (action === 'launch' && ready.length) { if (!isOpenNow()) { close(); syncButton(); window.notice?.('함대 동원령 기간이 끝났습니다. 금·토·일요일(한국 시간)에 다시 열립니다.'); } else startBattle(gate, ships); }
    };
  }

  // ── 퇴각 함선 재정비 ───────────────────────────────────────────────────────
  function askRefit(ship) {
    if (!ship || ship.ratio > 0 || readDaily().refitUsed[ship.key]) return;
    const cost = SHIP_REFIT_COST[ship.rarity] || 10, have = Number(resources().thorium) || 0;
    overlay.querySelector('.fm-confirm')?.remove();
    overlay.insertAdjacentHTML('beforeend', `<div class="fm-confirm" role="dialog" aria-label="함선 재정비"><div><small>SHIP REFIT</small><h3>${esc(ship.name)} 재정비</h3><p>토륨 ${cost}을 사용해 내구도를 모두 회복하고 다시 출전시킵니다.<br>재정비는 함선마다 하루 1회만 할 수 있습니다.</p><p class="fm-confirm-have">보유 토륨 <b>${num(have)}</b>${have < cost ? ' · 토륨이 부족합니다' : ''}</p><div class="fm-confirm-actions"><button type="button" data-fm="refit-no">취소</button><button type="button" class="is-go" data-fm="refit-yes" data-key="${esc(ship.key)}" ${have < cost ? 'disabled' : ''}>재정비 · 토륨 ${cost}</button></div></div></div>`);
  }
  function doRefit(key) {
    const ship = rosterShips().find(item => item.key === key);
    const daily = readDaily();
    if (!ship || ship.ratio > 0 || daily.refitUsed[key]) { renderLobby(); return; }
    if (!spendThorium(SHIP_REFIT_COST[ship.rarity] || 10)) { renderLobby('토륨이 부족합니다.'); return; }
    const data = read(), hull = { ...readHull() };
    hull[key] = 1;
    daily.refitUsed[key] = true;
    data.day = today(); data.hull = hull; data.daily = daily;
    write(data);
    renderLobby(`${ship.name} 재정비 완료 · 다시 출전합니다.`);
  }

  // ── 보급 카드 ─────────────────────────────────────────────────────────────
  function rollCards(daily) {
    const pool = CARDS.filter(card => !card.legend || !daily.legendShown), hand = [];
    while (hand.length < 3 && pool.length) {
      const card = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      if (card.legend && hand.some(item => item.legend)) continue;
      hand.push(card);
    }
    if (hand.some(card => card.legend)) daily.legendShown = true;
    return hand.map(card => card.id);
  }
  function applyCard(id) {
    const card = CARDS.find(item => item.id === id);
    if (!card) return '';
    const data = read(), daily = readDaily(data), hull = { ...readHull() }, ships = rosterShips();
    daily.atk += card.atk || 0; daily.spd += card.spd || 0; daily.guard += card.guard || 0;
    const down = ships.filter(ship => ship.ratio <= 0);
    let revived = 0;
    if (card.refit) {
      for (let i = down.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [down[i], down[j]] = [down[j], down[i]]; }
      down.slice(0, Math.min(card.refit, down.length)).forEach(ship => { hull[ship.key] = 1; revived += 1; });
    }
    if (card.heal) ships.forEach(ship => { if (ship.ratio > 0 && ship.ratio < 1) hull[ship.key] = Math.min(1, Math.round((ship.ratio + card.heal) * 1000) / 1000); });
    daily.picks.push(id); daily.pending = null;
    data.day = today(); data.hull = hull; data.daily = daily;
    write(data);
    const title = card.title || CARD_KINDS[card.kind].title;
    return `보급 카드 '${title}' 적용${card.refit ? (revived ? ` · ${revived}척 재정비` : ' · 재정비할 퇴각 함선이 없습니다') : ''}`;
  }
  const cardMarkup = card => {
    const title = card.title || CARD_KINDS[card.kind].title;
    return `<button type="button" class="fm-card" data-card="${card.id}" data-kind="${card.kind}" data-tier="${card.tier}" aria-label="${title} ${card.value}. ${card.desc}"><span class="fm-card-glow" aria-hidden="true"></span><small class="fm-card-kind">${CARD_KINDS[card.kind].label}</small><span class="fm-card-icon" aria-hidden="true">${CARD_ICONS[card.legend ? card.id : card.kind]}</span><b class="fm-card-title">${title}</b><strong class="fm-card-value">${card.value}</strong><p class="fm-card-desc">${card.desc}</p><span class="fm-card-tier" aria-hidden="true">${card.legend ? '★ 전설 ★' : '◆'.repeat(card.tier)}</span></button>`;
  };
  function renderCards(pending) {
    stop();
    const cards = pending.cards.map(id => CARDS.find(card => card.id === id)).filter(Boolean);
    const down = rosterShips().filter(ship => ship.ratio <= 0).length;
    overlay.innerHTML = `
      <div class="fm-cards-screen">
        <div class="fm-cards-head"><small>SUPPLY CARDS</small><h2>보급 카드 선택</h2><p>제 ${pending.gate} 관문 돌파 보상입니다. 3장 중 1장을 고르면 다음 날 0시(한국 시간)까지 효과가 유지됩니다.</p></div>
        <div class="fm-cards">${cards.map(cardMarkup).join('')}</div>
        <p class="fm-note fm-cards-note">${down ? `지금 퇴각한 함선 ${down}척` : '지금 퇴각한 함선이 없습니다.'}</p>
        <button type="button" class="fm-launch fm-card-confirm" data-fm="card-pick" disabled><span>카드 선택</span><small>카드를 눌러 고르세요</small></button>
      </div>`;
    let selected = '';
    const confirm = overlay.querySelector('.fm-card-confirm');
    overlay.onclick = event => {
      const card = event.target.closest('[data-card]');
      if (card) {
        selected = card.dataset.card;
        overlay.querySelectorAll('[data-card]').forEach(item => item.classList.toggle('is-picked', item === card));
        const chosen = CARDS.find(item => item.id === selected);
        confirm.disabled = false;
        confirm.querySelector('small').textContent = `${chosen.title || CARD_KINDS[chosen.kind].title} ${chosen.value}`;
        return;
      }
      if (event.target.closest('[data-fm="card-pick"]') && selected) renderLobby(applyCard(selected));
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
    const daily = readDaily(), power = (1 + daily.atk) * (1 + daily.spd);
    const allies = ships.map((ship, index) => ({ ...ship, dps: ship.dps * power, rate: 1 + daily.spd, maxHp: ship.hp, hp: ship.hp * ship.ratio, out: ship.ratio <= 0, x: slots[index].x, y: ship.ratio <= 0 ? 1.3 : slots[index].y, homeY: slots[index].y, dead: ship.ratio <= 0, fire: Math.random() * .8, shot: Math.floor(Math.random() * 5), phase: Math.random() * 6.28, trait: TRAITS[ship.type] }));
    const plan = gatePlan(gate);
    const sim = { day: today(), gate, canvas, ctx: canvas.getContext('2d'), allies, enemies: [], plan, waveIndex: 0, time: 0, speed: 1, killed: 0, refits: REFIT_USES, tracers: [], fx: [], warnings: [], booms: [], bubbles: [], bubbleTimer: 2, announce: null, over: false, win: false, reason: '', w: 0, h: 0, dpr: 1 };
    sim.guard = Math.min(GUARD_CAP, daily.guard);
    sim.maxHp = allies.reduce((s, a) => s + a.maxHp, 0);
    layout(sim);
    updateHud(sim);
    return sim;
  }

  function spawnWave(sim, wave) {
    const scale = sim.plan.scale;
    wave.squads.forEach((squad, index) => {
      const spec = SQUADS[squad.kind];
      sim.enemies.push({ kind: squad.kind, label: spec.label, image: spec.image, count: squad.count, unitHp: spec.hp * scale, hp: spec.hp * scale * squad.count, maxHp: spec.hp * scale * squad.count, dps: spec.dps * scale, burst: (spec.burst || 0) * scale, range: spec.range, speed: spec.speed, x: .1 + (index % 6) * .16 + rand(-.03, .03), y: -.05 - Math.floor(index / 6) * .09 - rand(0, .04), dead: false, jitter: Math.random() * 6.28 });
    });
    if (wave.commander) {
      sim.enemies.push({ kind: 'commander', label: COMMANDER.label, image: COMMANDER.image, count: 1, unitHp: COMMANDER.hp * scale, hp: COMMANDER.hp * scale, maxHp: COMMANDER.hp * scale, dps: COMMANDER.dps * scale, burst: 0, range: COMMANDER.range, speed: COMMANDER.speed, x: .5, y: -.12, dead: false, jitter: 0, commander: true });
      say(sim, '외계 지휘함 출현', 'boss');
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
    // 퇴각한 함선은 화면 아래로 물러나 사라지고, 재정비로 돌아오면 아래에서 제자리로 올라온다.
    sim.allies.forEach(ally => {
      if (ally.out) return;
      if (ally.dead) { if (ally.y < 1.3) { ally.retreatV = Math.min(.55, (ally.retreatV || .03) + dt * .45); ally.y += ally.retreatV * dt; } }
      else if (ally.y > ally.homeY) { ally.retreatV = 0; ally.y = Math.max(ally.homeY, ally.y - .32 * dt); }
    });
    const liveAllies = sim.allies.filter(a => !a.dead), liveEnemies = sim.enemies.filter(e => !e.dead);
    // 아군 사격
    liveAllies.forEach(ally => {
      const [target, gap] = nearest(ally, liveEnemies, aspect);
      if (!target || gap > ally.trait.range || target.y < -.02) return;
      const damage = ally.dps * dt;
      hitEnemy(sim, target, damage);
      if (ally.trait.splash) liveEnemies.forEach(other => { if (other !== target && !other.dead && dist(other, target, aspect) < .1) hitEnemy(sim, other, damage * ally.trait.splash); });
      ally.fire -= dt;
      if (ally.fire <= 0) {
        const weapon = ally.weapons[ally.shot++ % ally.weapons.length], spec = WEAPONS[weapon];
        ally.fire = spec.cool * rand(.85, 1.15) / (ally.rate || 1);
        fireWeapon(sim, ally, target, weapon, spec, liveEnemies, aspect);
      }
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
    // 지휘함 광역 포격
    liveEnemies.forEach(enemy => {
      if (!enemy.commander || enemy.dead || enemy.y < 0) return;
      enemy.blast = (enemy.blast ?? COMMANDER_BLAST.first) - dt;
      if (enemy.blast > 0) return;
      enemy.blast = COMMANDER_BLAST.every;
      const aim = pick(sim.allies.filter(a => !a.dead));
      if (aim) sim.warnings.push({ x: aim.x, y: aim.y, r: COMMANDER_BLAST.radius, life: COMMANDER_BLAST.warn, max: COMMANDER_BLAST.warn, damage: COMMANDER_BLAST.damage * plan.scale, from: enemy });
    });
    sim.warnings = sim.warnings.filter(w => {
      w.life -= dt;
      if (w.life > 0) return true;
      sim.allies.forEach(a => { if (!a.dead && dist(a, w, aspect) <= w.r) hitAlly(sim, a, w.damage); });
      sim.booms.push({ x: w.x, y: w.y, life: .5, size: 4 });
      sim.fx.push({ kind: 'shock', x: w.x, y: w.y, r: w.r, life: .45, max: .45 });
      return false;
    });
    // 무기 탄 이동
    sim.fx = sim.fx.filter(f => {
      f.life -= dt;
      if (f.kind === 'shell' || f.kind === 'missile' || f.kind === 'fighter') {
        if (f.life <= 0) { if (f.kind !== 'fighter' && sim.booms.length < 50) sim.booms.push({ x: f.tx, y: f.ty, life: .25, size: f.kind === 'missile' ? 1.1 : .55 }); return false; }
        return true;
      }
      return f.life > 0;
    });
    // 효과
    sim.tracers = sim.tracers.filter(t => (t.life -= dt) > 0);
    sim.booms = sim.booms.filter(b => (b.life -= dt) > 0);
    sim.bubbles = sim.bubbles.filter(b => (b.life -= dt) > 0);
    if (sim.announce && (sim.announce.life -= dt) <= 0) sim.announce = null;
    sim.bubbleTimer -= dt;
    if (sim.bubbleTimer <= 0) {
      sim.bubbleTimer = rand(2.6, 4.2);
      if (liveAllies.length) { const a = pick(liveAllies); bubble(sim, a, a.name, pick(ALLY_LINES), false); }
    }
    // 끝
    const enemiesLeft = sim.enemies.some(e => !e.dead) || sim.waveIndex < plan.waves.length;
    if (!sim.allies.some(a => !a.dead) && sim.refits <= 0) end(sim, false, '함대가 모두 퇴각했습니다.');
    else if (!sim.allies.some(a => !a.dead)) end(sim, false, '함대가 모두 퇴각했습니다.');
    else if (!enemiesLeft) end(sim, true, '외계 대함대를 물리쳤습니다.');
    else if (sim.time >= TIME_LIMIT) end(sim, false, '제한 시간이 끝났습니다.');
    // 전투 도중 앱을 닫아도 그때까지 입은 피해가 남도록 2초마다 저장한다.
    sim.saveTimer = (sim.saveTimer ?? 2) - dt;
    if (sim.saveTimer <= 0 && !sim.over) { sim.saveTimer = 2; saveHull(sim.allies); }
    sim.hudTimer = (sim.hudTimer || 0) - dt;
    if (sim.hudTimer <= 0) { sim.hudTimer = .2; updateHud(sim); }
  }

  function fireWeapon(sim, ally, target, weapon, spec, liveEnemies, aspect) {
    const fx = sim.fx, room = fx.length < 260;
    const sx = ally.x, sy = ally.y - .012, tx = target.x + rand(-.02, .02), ty = target.y + rand(-.012, .012);
    if (weapon === '함포') { if (room) fx.push({ kind: 'shell', sx, sy, tx, ty, life: .32, max: .32 }); return; }
    if (weapon === '레이저포') { if (room) fx.push({ kind: 'beam', sx, sy, tx, ty, life: .16, max: .16, color: '#ff6f86', width: 1.3 }); return; }
    if (weapon === '미사일') {
      if (room) fx.push({ kind: 'missile', sx, sy, tx, ty, bend: rand(-.08, .08), life: .6, max: .6 });
      return;
    }
    if (weapon === '관통레이저') {
      // 함선에서 대상 방향으로 화면 끝까지 뻗는 굵은 광선(모양만).
      const dx = (tx - sx) * aspect, dy = ty - sy, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      const ex = sx + ux * 1.4 / aspect, ey = sy + uy * 1.4;
      if (room) fx.push({ kind: 'beam', sx, sy, tx: ex, ty: ey, life: .3, max: .3, color: '#7ff3ff', width: 3 });
      return;
    }
    if (weapon === '전기') {
      const chain = liveEnemies.filter(o => o !== target && !o.dead).sort((a, b) => dist(a, target, aspect) - dist(b, target, aspect)).slice(0, 2).filter(o => dist(o, target, aspect) < .16);
      const points = [[sx, sy], [tx, ty], ...chain.map(o => [o.x, o.y])];
      if (room) fx.push({ kind: 'bolt', points, life: .2, max: .2 });
      return;
    }
    if (weapon === '함재기' && room) for (let i = 0; i < 2; i += 1) fx.push({ kind: 'fighter', sx: sx + (i ? .015 : -.015), sy, tx: tx + rand(-.03, .03), ty: ty + rand(-.02, .02), life: 1.1, max: 1.1 });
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
    ally.hp -= damage * ally.trait.taken * (1 - (sim.guard || 0));
    if (ally.hp <= 0) { ally.hp = 0; ally.dead = true; sim.booms.push({ x: ally.x, y: ally.y, life: .5, size: 1.2 }); say(sim, `${ally.name} 퇴각`, 'danger'); }
  }
  function refit(sim) {
    const down = sim.allies.filter(a => a.dead && !a.out);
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
    saveHull(sim.allies);
    // 일일 명령 '전선 순찰'(출격 1회)·'함대 소탕'(격파 수), 업적 '백전노장'에 동원령 전투를 넣는다.
    window.addMissionProgress?.('daily', 'patrol', 1);
    window.addMissionProgress?.('daily', 'mobilize', 1);
    if (sim.killed > 0) window.addMissionProgress?.('daily', 'sweep', sim.killed);
    window.addAchievementValue?.('battles', 1);
    const sameDay = sim.day === today();
    if (win && sameDay) { const data = read(), progress = gateProgress(data); data.best = Math.max(bestGate(data), sim.gate); data.cleared = Math.max(progress.cleared, sim.gate); data.selected = Math.min(data.cleared + 1, sim.gate + 1); data.gateDay = today(); write(data); }
    // 보급 카드: 그날 처음 돌파한 관문이면 3장을 뽑아 둔다(앱을 닫아도 다음에 열 때 고를 수 있게 저장).
    if (win && sameDay) { const daily = readDaily(); if (!daily.gates.includes(sim.gate)) { daily.gates.push(sim.gate); daily.pending = { gate: sim.gate, cards: rollCards(daily) }; saveDaily(daily); sim.cardPending = true; const loot = gateLootFor(sim.gate); if (loot && window.grantExplorationLoot?.(loot.itemId, 1) !== false) sim.loot = loot; } }
    updateHud(sim);
  }
  // 결과 보기: 남은 전투를 같은 규칙으로 끝까지 계산한다(재정비는 함대가 절반 넘게 퇴각하면 자동으로 쓴다).
  function skip(sim) {
    let guard = 0;
    while (!sim.over && guard < 20000) {
      if (sim.refits > 0 && sim.allies.some(a => a.dead && !a.out) && sim.allies.filter(a => a.dead).length > sim.allies.length / 2) refit(sim);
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
    if (refitButton) refitButton.disabled = sim.refits <= 0 || !sim.allies.some(a => a.dead && !a.out) || sim.over;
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
        const shown = Math.min(enemy.count, 22), size = 10;
        for (let i = 0; i < shown; i += 1) {
          const angle = enemy.jitter + i * 2.4, r = 4.2 * Math.sqrt(i + .5);
          const x = cx + Math.cos(angle + sim.time * .8) * r, y = cy + Math.sin(angle + sim.time * .8) * r * .6;
          if (sprite) ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size); else { ctx.fillStyle = '#ff5a6e'; ctx.fillRect(x - 3, y - 3, 6, 6); }
        }
      }
      plate(ctx, cx, cy - (enemy.commander ? 50 : 26), enemy.commander ? enemy.label : `${enemy.label} ${enemy.count}`, '#ff6a7a', enemy.hp / enemy.maxHp);
    });
    // 아군 함선
    sim.allies.forEach(ally => {
      if (ally.out || ally.y > 1.12) return;
      const [cx, cy] = P(ally.x + (ally.dead ? Math.sin(sim.time * 9 + ally.phase) * .002 : 0), ally.y + (ally.dead ? 0 : Math.sin(sim.time * 1.6 + ally.phase) * .003));
      if (ally.dead) for (let i = 0; i < 3; i += 1) { ctx.fillStyle = `rgba(150,160,178,${.28 - i * .08})`; ctx.beginPath(); ctx.arc(cx + Math.sin(sim.time * 5 + i) * 2, cy - 9 - i * 6, 3 + i * 1.6, 0, 6.28); ctx.fill(); }
      ctx.globalAlpha = 1;
      const sprite = img(ally.image), size = ally.type === 'dreadnought' ? 20 : ally.type === 'battlecruiser' ? 18 : 16;
      if (sprite) {
        const ratio = sprite.naturalHeight / sprite.naturalWidth, sw = ratio > 1 ? size / ratio : size, sh = ratio > 1 ? size : size * ratio;
        if (ally.angle) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(ally.angle); ctx.drawImage(sprite, -sw / 2, -sh / 2, sw, sh); ctx.restore(); }
        else ctx.drawImage(sprite, cx - sw / 2, cy - sh / 2, sw, sh);
      }
      else { ctx.fillStyle = RARITY_COLOR[ally.rarity]; ctx.beginPath(); ctx.moveTo(cx, cy - 10); ctx.lineTo(cx + 7, cy + 8); ctx.lineTo(cx - 7, cy + 8); ctx.fill(); }
      ctx.globalAlpha = 1;
      plate(ctx, cx, cy + 15, ally.name, RARITY_COLOR[ally.rarity], ally.hp / ally.maxHp, true);
    });
    // 지휘함 포격 경고
    sim.warnings.forEach(wn => {
      const k = 1 - wn.life / wn.max, rx = wn.r * h / 1, cx = wn.x * w, cy = wn.y * h;
      ctx.save(); ctx.beginPath(); ctx.ellipse(cx, cy, rx, rx, 0, 0, 6.28);
      ctx.fillStyle = `rgba(255,60,70,${.12 + .2 * k})`; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = `rgba(255,90,90,${.5 + .5 * Math.abs(Math.sin(sim.time * 14))})`; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx, cy, rx * k, rx * k, 0, 0, 6.28); ctx.strokeStyle = 'rgba(255,200,120,.8)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      if (wn.from && !wn.from.dead) { ctx.strokeStyle = `rgba(255,80,90,${.25 + .35 * k})`; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(wn.from.x * w, wn.from.y * h); ctx.lineTo(cx, cy); ctx.stroke(); ctx.setLineDash([]); }
    });
    // 무기
    sim.fx.forEach(f => {
      const k = 1 - Math.max(0, f.life) / f.max;
      if (f.kind === 'shell') { const x = (f.sx + (f.tx - f.sx) * k) * w, y = (f.sy + (f.ty - f.sy) * k) * h; ctx.fillStyle = '#ffe28a'; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 6.28); ctx.fill(); }
      else if (f.kind === 'missile') {
        const at = t => { const bx = f.sx + (f.tx - f.sx) * t + Math.sin(t * Math.PI) * f.bend, by = f.sy + (f.ty - f.sy) * t; return [bx * w, by * h]; };
        const [x, y] = at(k), [px, py] = at(Math.max(0, k - .18));
        ctx.strokeStyle = 'rgba(220,220,230,.45)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
        ctx.fillStyle = '#ffb35a'; ctx.beginPath(); ctx.arc(x, y, 1.8, 0, 6.28); ctx.fill();
      } else if (f.kind === 'beam') {
        ctx.globalAlpha = Math.min(1, f.life / f.max * 1.6); ctx.strokeStyle = f.color; ctx.lineWidth = f.width; ctx.shadowColor = f.color; ctx.shadowBlur = 6;
        ctx.beginPath(); ctx.moveTo(f.sx * w, f.sy * h); ctx.lineTo(f.tx * w, f.ty * h); ctx.stroke(); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      } else if (f.kind === 'bolt') {
        ctx.globalAlpha = Math.min(1, f.life / f.max * 1.5); ctx.strokeStyle = '#b9c6ff'; ctx.lineWidth = 1.3; ctx.shadowColor = '#8aa0ff'; ctx.shadowBlur = 5; ctx.beginPath();
        for (let i = 0; i < f.points.length - 1; i += 1) {
          const [ax, ay] = f.points[i], [bx, by] = f.points[i + 1];
          ctx.moveTo(ax * w, ay * h);
          for (let j = 1; j <= 4; j += 1) { const t = j / 4; ctx.lineTo((ax + (bx - ax) * t) * w + (j < 4 ? rand(-4, 4) : 0), (ay + (by - ay) * t) * h + (j < 4 ? rand(-4, 4) : 0)); }
        }
        ctx.stroke(); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      } else if (f.kind === 'fighter') {
        const go = k < .5 ? k * 2 : (1 - k) * 2, x = (f.sx + (f.tx - f.sx) * go) * w, y = (f.sy + (f.ty - f.sy) * go) * h, dir = k < .5 ? -1 : 1;
        ctx.fillStyle = '#d8ecff'; ctx.beginPath(); ctx.moveTo(x, y + 3 * dir); ctx.lineTo(x - 2, y - 2 * dir); ctx.lineTo(x + 2, y - 2 * dir); ctx.closePath(); ctx.fill();
        if (Math.abs(k - .5) < .06) { ctx.fillStyle = '#ffe28a'; ctx.fillRect(x - .7, y - 6, 1.4, 4); }
      } else if (f.kind === 'shock') {
        ctx.strokeStyle = `rgba(255,140,90,${f.life / f.max})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x * w, f.y * h, f.r * h * (.4 + k * .8), 0, 6.28); ctx.stroke();
      }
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
      ${sim.loot ? `<p class="fm-result-loot"><img src="${sim.loot.image}" alt=""/>${esc(sim.loot.got)} 획득했습니다.</p>` : ''}
      ${sim.cardPending ? '<p class="fm-result-card">보급 카드 3장 중 1장을 고를 수 있습니다.</p>' : ''}
      <button type="button" data-fm="result">${sim.cardPending ? '보급 카드 선택' : sim.win ? '다음 관문으로' : '편성 화면으로'}</button></div>`;
    overlay.querySelector('.fm-battle')?.append(panel);
    overlay.querySelector('.fm-status')?.replaceChildren(document.createTextNode(sim.win ? '돌파 완료' : '동원 종료'));
    const done = sim;
    overlay.onclick = event => { if (event.target.closest('[data-fm="result"]')) { if (sim === done) sim = null; renderLobby(); } };
  }

  // ── 함교 진입 버튼 ─────────────────────────────────────────────────────────
  // 한국 시간 요일로 판단한다. 전투 중에 0시가 지나도 그 전투는 끝까지 진행된다.
  const isOpenNow = () => OPEN_EVERY_DAY || OPEN_DAYS.includes(new Date(Date.now() + 9 * 3600e3).getUTCDay());
  const syncButton = () => { const button = document.querySelector('#command-deck .mobilization-menu'); if (button) button.hidden = !isOpenNow(); };
  setInterval(syncButton, 60000);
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
  window.isFleetMobilizationOpen = isOpenNow;
  window.FleetMobilization = { open, close, isOpen: isOpenNow, rosterShips, gatePlan, current: () => sim, clearedGates: () => bestGate(), cards: CARDS, daily: () => readDaily(), gateLoot: GATE_LOOT, rollGateLoot, gateLootFor };
})();
