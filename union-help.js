// 기술협력소 — 무기 연구·연합 연구·함대파견의 협력(시간 단축) 규칙, 서버와 맞추기, 화면.
// 일을 시작하면 자동으로 연합 목록에 오르고, 연합원이 '협력'을 누를 때마다 남은 시간이 줄어든다. 계산은 서버(_lib/cooperation.js)와 같다.
(() => {
  'use strict';
  // 협력 1명당 처음 걸리는 시간의 per 만큼, max 명까지 줄어든다. 서버의 HELP_RULES 와 같은 값이어야 한다.
  const RULES = { weapon: { per: .05, max: 10 }, dev: { per: .03, max: 10 }, dispatch: { per: .02, max: 10 } };
  const KIND_LABEL = { weapon: '무기 연구', dev: '연합 연구', dispatch: '함대파견' };
  const SCREEN_EVERY = 20000, JOB_EVERY = 120000, IDLE_EVERY = 600000;   // 다시 받는 간격: 협력소 화면 / 진행 중인 일이 있을 때 / 평소
  const percent = value => `${Math.round(value * 100)}%`;
  const esc = text => String(text ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const shorten = (kind, ms, helps) => Math.round(ms * (1 - RULES[kind].per * Math.min(RULES[kind].max, Math.max(0, Number(helps) || 0))));
  const clock = ms => {
    const total = Math.max(0, Math.ceil(ms / 1000)), pad = n => String(n).padStart(2, '0');
    return `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total % 3600 / 60))}:${pad(total % 60)}`;
  };
  // 남은 시간 표시. data-until 이 있는 글자는 아래 타이머가 1초마다 고친다.
  const clockMarkup = until => `<b class="mono" data-until="${Math.round(until)}">${clock(until - Date.now())}</b>`;

  let state = { union: false, list: [] }, receivedAt = 0, lastTry = 0, running = null, again = false, signature = '';
  const jobs = () => {
    const weapon = window.WeaponDev?.job?.(), dispatch = window.UnionCommand?.helpJob?.();
    return { ...(weapon ? { weapon } : {}), ...(dispatch ? { dispatch } : {}) };
  };
  const open = () => state.list.map(item => ({ ...item, until: receivedAt + item.left })).filter(item => item.until > Date.now());
  const canGive = item => !item.self && !item.helped && item.helps < item.max;
  const pending = () => open().filter(canGive).length;

  function accept(data) {
    state = data; receivedAt = Date.now();
    for (const [kind, owner] of [['weapon', window.WeaponDev], ['dispatch', window.UnionCommand]]) {
      const mine = data.mine?.[kind];
      if (mine) owner?.applyHelps?.(mine.key, mine.helps);
    }
    if (data.cheer) window.Online?.rememberCheer?.(data.cheer);
    const next = JSON.stringify(data.list.map(item => [item.id, item.helps, item.helped]));
    if (next !== signature) { signature = next; window.dispatchEvent(new Event('union-data-updated')); window.ClaimDots?.soon?.(); }
  }
  // 내 일을 알리고 목록을 받는다. 서버에 닿지 않으면 조용히 넘어간다(시간은 원래대로 흐른다).
  async function sync() {
    if (running) { again = true; return running; }
    lastTry = Date.now();
    running = (async () => {
      try { if (await window.Online?.helpReady?.()) accept(await window.Online.help({ action: 'sync', jobs: jobs() })); }
      catch { /* 다음 차례에 다시 시도한다 */ }
    })();
    try { await running; } finally { running = null; }
    if (again) { again = false; return sync(); }
  }
  async function give(id) {
    const data = await window.Online.help({ action: 'give', id });
    accept(data);
    return data;
  }

  const card = item => {
    const action = item.self ? '<span class="help-state">내 요청</span>'
      : item.helped ? '<span class="help-state done">협력 완료</span>'
      : item.helps >= item.max ? '<span class="help-state">인원 마감</span>'
      : `<button type="button" class="fac-btn small" data-help-give="${item.id}">협력</button>`;
    const who = item.kind === 'dev' ? '연합 공동' : esc(window.Moderation?.canModerate?.('player', item.playerId) ? window.Moderation.label('player', item.playerId, item.name) : item.name);
    return `<li class="help-card help-${item.kind}"><div class="help-main"><small>${KIND_LABEL[item.kind]} · ${who}</small><b>${esc(item.label)}</b><span>남은 시간 ${clockMarkup(item.until)} · 협력 ${item.helps}/${item.max}</span></div>${action}</li>`;
  };
  function screen({ heroHtml, panel, union }) {
    const hero = heroHtml('tech', '기술협력소');
    if (!union?.dev) return `${hero}${panel('기술협력소', '<p class="union-hint">정식 연합에서 이용할 수 있습니다.</p>')}`;
    const all = open(), waiting = all.filter(canGive), mine = all.filter(item => item.self), rest = all.filter(item => !item.self && !canGive(item));
    const todo = window.unionTodoCard?.(waiting.length ? `협력할 수 있는 요청이 ${waiting.length}건 있습니다` : '지금은 협력할 요청이 없습니다', waiting.length ? '협력을 누르면 남은 시간이 바로 줄어듭니다. 비용은 없습니다.' : '연합원이 연구나 파견을 시작하면 이곳에 자동으로 표시됩니다.') || '';
    const list = items => `<ul class="help-list">${items.map(card).join('')}</ul>`;
    const others = [...waiting, ...rest];
    const rules = Object.entries(RULES).map(([kind, rule]) => `<li><span>${KIND_LABEL[kind]}</span><b>1명당 ${percent(rule.per)}</b><em>${rule.max}명 · 최대 ${percent(rule.per * rule.max)}</em></li>`).join('');
    return `${hero}${todo}${panel('협력 요청 <small class="ko">연합원이 진행 중인 일</small>', others.length ? list(others) : '<p class="union-empty">진행 중인 요청이 없습니다.</p>')}${panel('내 요청 <small class="ko">협력을 기다리는 일</small>', mine.length ? list(mine) : '<p class="union-empty">무기 연구나 함대파견을 시작하면 자동으로 등록됩니다.</p>')}${panel('단축 시간 안내', `<ul class="help-rules">${rules}</ul><p class="union-hint">처음 걸리는 시간을 기준으로 줄어듭니다. 요청마다 한 번씩 협력할 수 있습니다.</p>`)}`;
  }
  function bind(host, notify, render) {
    host.querySelectorAll('[data-help-give]').forEach(button => button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const { saved } = await give(Number(button.dataset.helpGive));
        notify(`협력했습니다. 남은 시간이 ${saved >= 60000 ? `${Math.round(saved / 60000)}분` : `${Math.round(saved / 1000)}초`} 줄었습니다.`);
      } catch (error) { notify(error.message || '처리하지 못했습니다.'); await sync(); render(true); }
    }));
  }

  const techVisible = () => Boolean(document.querySelector('#earth-union .fac-tech')?.offsetParent);
  setInterval(() => {
    let finished = false;
    document.querySelectorAll('[data-until]').forEach(el => {
      const left = Number(el.dataset.until) - Date.now();
      el.textContent = clock(left);
      if (left <= 0) { el.removeAttribute('data-until'); finished = true; }
    });
    if (finished) setTimeout(() => { window.Online?.staleUnion?.(); sync(); window.dispatchEvent(new Event('union-data-updated')); }, 1200);
    if (document.visibilityState !== 'visible') return;
    const wait = techVisible() ? SCREEN_EVERY : Object.keys(jobs()).length ? JOB_EVERY : IDLE_EVERY;
    if (lastTry && Date.now() - lastTry >= wait) sync();
  }, 1000);
  // 연구·파견을 시작하거나 끝내면 바로 목록에 반영한다.
  window.addEventListener('union-help-changed', () => setTimeout(sync, 200));
  window.addEventListener('load', () => setTimeout(sync, 7000));

  window.UnionHelp = { RULES, shorten, clock, clockMarkup, sync, pending, screen, bind };
})();
