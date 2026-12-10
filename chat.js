// 시스템·전체·연합·귀속말 채팅. 실시간 연결 없이 몇 초마다 새 메시지를 묻는다(서버 /api/chat).
// 함교의 전선 출격 버튼과 하단 메뉴 사이에 가장 최근 채팅 한 줄을 보여 주고, 그 줄을 누르면 채팅 창이 열린다.
// 창을 열면 5초마다 보고 있는 탭을, 닫혀 있으면(함교가 보일 때만) 60초마다 전체·연합·귀속말을 한 번에 확인해 한 줄과 새 메시지 수를 고친다.
// 확인 한 번이 서버 쓰기 1회(횟수 제한 기록)를 쓰므로, 요청 수를 늘리는 변경은 서버 비용을 함께 따져 본다.
// 시스템 탭은 서버가 아니라 이 기기에 뜬 안내 문구(window.notice) 기록이다.
// 온라인 기능(서버 모드)이 켜지기 전에는 한 줄을 보이지 않는다. 신고·차단은 moderation.js 를 쓴다.
(() => {
  const STORE = 'starfleet-chat-v1';           // { unionSeen, whisperSeen: 마지막으로 본 메시지 id, tab, system: [{at,text}] }
  const OPEN_EVERY = 5000, CLOSED_EVERY = 60000, MAX_KEEP = 200, MAX_LEN = 80, MAX_SYSTEM = 40;
  const TABS = ['system', 'global', 'union', 'whisper'];
  const TAB_LABEL = { system: '시스템', global: '전체', union: '연합', whisper: '귀속말' };
  const LINE_TAG = { global: '전체', union: '연합', whisper: '귀속말' };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const read = () => { try { return JSON.parse(localStorage.getItem(STORE) || 'null') || {}; } catch { return {}; } };
  const write = patch => { try { localStorage.setItem(STORE, JSON.stringify({ ...read(), ...patch })); } catch {} };
  const toast = message => window.notice?.(message);
  const M = () => window.Moderation;
  const timeText = at => { const d = new Date(at); const same = new Date().toDateString() === d.toDateString(); return same ? d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : `${d.getMonth() + 1}/${d.getDate()} ${d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`; };

  const fresh = () => ({ messages: [], last: 0, loaded: false, canWrite: false, reason: '' });
  const channels = { global: fresh(), union: fresh(), whisper: fresh() };
  let system = Array.isArray(read().system) ? read().system.filter(item => item && item.text).slice(0, MAX_SYSTEM) : [];
  let tab = TABS.includes(read().tab) ? read().tab : 'global';
  let whisperTo = null;                         // { id, name } 귀속말 받는 함장
  let panel = null, line = null, timer = 0, busy = false, online = false, unread = 0, tick = 0;

  // ── 시스템 기록: 화면 아래에 잠깐 뜨는 안내 문구를 모아 둔다 ──
  function addSystem(message) {
    const text = String(message ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (system[0]?.text === text && Date.now() - system[0].at < 2000) return;
    system = [{ at: Date.now(), text }, ...system].slice(0, MAX_SYSTEM);
    write({ system });
    if (panel && tab === 'system') render();
  }
  function hookNotice() {
    const original = window.notice;
    if (typeof original !== 'function' || original.__chatLogged) return;
    const wrapped = function (message) { addSystem(message); return original.apply(this, arguments); };
    wrapped.__chatLogged = true;
    window.notice = wrapped;
  }
  hookNotice();
  window.addEventListener('DOMContentLoaded', hookNotice);

  // ── 서버 ──
  const call = (path, options) => window.Online.call(path, options);
  async function pull(name) {
    return applyChannel(name, await call(`/chat?channel=${name}&after=${channels[name].loaded ? channels[name].last : 0}`));
  }
  function applyChannel(name, data) {
    const ch = channels[name];
    ch.canWrite = Boolean(data.canWrite); ch.reason = data.reason || ''; ch.banUntil = data.banUntil || null; ch.unionName = data.unionName || '';
    const added = (data.messages || []).filter(m => !ch.messages.some(x => x.id === m.id));
    if (!ch.loaded) ch.messages = [];
    ch.messages = [...ch.messages, ...added].slice(-MAX_KEEP);
    ch.last = ch.messages.length ? ch.messages[ch.messages.length - 1].id : ch.last;
    ch.loaded = true;
    return added.length;
  }
  const blockedMessage = m => !m.mine && Boolean(M()?.isBlocked('player', m.playerId));

  // ── 새 메시지 표시(연합·귀속말) ──
  function countUnread() {
    const seen = read();
    const union = channels.union.messages.filter(m => m.id > (Number(seen.unionSeen) || 0) && !m.mine && !blockedMessage(m)).length;
    const whisper = channels.whisper.messages.filter(m => m.id > (Number(seen.whisperSeen) || 0) && !m.mine && !blockedMessage(m)).length;
    unread = union + whisper;
  }
  function markSeen(name) {
    const ch = channels[name];
    if (ch.last) write({ [name === 'union' ? 'unionSeen' : 'whisperSeen']: ch.last });
    updateLine();
  }

  // ── 함교 한 줄: 가장 최근 채팅 ──
  function latestChat() {
    let best = null, from = '';
    for (const name of ['global', 'union', 'whisper']) {
      for (let i = channels[name].messages.length - 1; i >= 0; i--) {
        const m = channels[name].messages[i];
        if (blockedMessage(m)) continue;
        if (!best || m.at > best.at) { best = m; from = name; }
        break;
      }
    }
    return best ? { m: best, name: from } : null;
  }
  function lineMarkup() {
    const last = latestChat();
    countUnread();
    const badge = unread ? `<span class="chatline-badge">${unread > 99 ? '99+' : unread}</span>` : '';
    if (!last) return `<span class="chatline-tag">채팅</span><span class="chatline-text empty">눌러서 대화에 참여하기</span>${badge}`;
    const { m, name } = last;
    const who = name === 'whisper' ? (m.mine ? `→ ${esc(m.to)}` : esc(m.name)) : esc(m.mine ? '나' : m.name);
    return `<span class="chatline-tag ${name}">${LINE_TAG[name]}</span><span class="chatline-text"><b>${who}</b> ${esc(m.body)}</span>${badge}`;
  }
  function updateLine() {
    if (!line) return;
    line.innerHTML = lineMarkup();
    line.setAttribute('aria-label', `채팅 열기${unread ? ` · 새 메시지 ${unread}개` : ''}`);
    line.dataset.from = latestChat()?.name || '';
  }
  // 전선 출격 버튼과 하단 메뉴 사이 가운데에 맞춘다(화면 크기가 달라도 배치 기준은 같다).
  function placeLine() {
    if (!line) return;
    const deck = document.getElementById('command-deck');
    const launch = deck?.querySelector('.deck-launch');
    const nav = document.querySelector('.fixed-nav');
    if (!deck || !launch || !nav || !launch.offsetParent) return;
    const d = deck.getBoundingClientRect(), l = launch.getBoundingClientRect(), n = nav.getBoundingClientRect();
    const scale = deck.offsetWidth ? d.width / deck.offsetWidth : 1;
    if (!scale || !l.width) return;
    const h = line.offsetHeight || 22;
    const gap = (n.top - l.bottom) / scale;
    line.style.left = `${(l.left - d.left) / scale}px`;
    line.style.width = `${l.width / scale}px`;
    line.style.top = `${(l.bottom - d.top) / scale + Math.max(1, (gap - h) / 2)}px`;
  }
  function mountLine() {
    const deck = document.getElementById('command-deck');
    if (!deck || line) return;
    line = document.createElement('button');
    line.type = 'button'; line.className = 'deck-chatline';
    line.onclick = () => open(line.dataset.from || undefined);
    deck.append(line);
    updateLine();
    placeLine();
    setTimeout(placeLine, 600);
  }

  // ── 채팅 창 ──
  function hintFor(name, ch) {
    if (name === 'whisper' && ch.reason === 'not-open') return '귀속말은 12월 17일부터 이용할 수 있습니다.';
    if (name === 'whisper' && !whisperTo && ch.reason !== 'banned' && ch.reason !== 'link-required') return '대화에서 함장의 메시지를 눌러 [귀속말 보내기]를 고르면 받는 사람이 정해집니다.';
    if (name === 'union' && ch.reason === 'no-union') return '연합에 가입하면 연합원끼리 대화할 수 있습니다.';
    if (ch.reason === 'banned') return `채팅 이용이 제한되어 있습니다${ch.banUntil ? ` (${timeText(ch.banUntil)}까지)` : ''}.`;
    if (ch.reason === 'link-required') return `${name === 'whisper' ? '귀속말' : '전체 채팅'}을 쓰려면 구글 계정을 연동해 주세요. (설정 › 계정연동)`;
    return '';
  }
  function messageMarkup(m) {
    const blocked = blockedMessage(m);
    const name = blocked ? '차단한 함장' : m.name;
    const body = blocked ? '<i class="chat-hidden">차단한 함장의 메시지입니다.</i>' : esc(m.body);
    const tappable = !m.mine ? ` role="button" tabindex="0" data-chat-msg="${m.id}"` : '';
    if (m.whisper) {
      const route = m.mine ? `<b>나</b><i>→</i><b>${esc(m.to)}</b>` : `<b>${esc(name)}</b><i>→</i><b>나</b>`;
      return `<li class="chat-msg whisper${m.mine ? ' mine' : ''}${blocked ? ' blocked' : ''}"${tappable}><div class="chat-meta">${route}<time>${timeText(m.at)}</time></div><p>${body}</p></li>`;
    }
    const union = tab === 'global' && m.union && !blocked ? `<em>${esc(m.union)}</em>` : '';
    return `<li class="chat-msg${m.mine ? ' mine' : ''}${blocked ? ' blocked' : ''}"${tappable}><div class="chat-meta"><b>${esc(name)}</b>${union}<time>${timeText(m.at)}</time></div><p>${body}</p></li>`;
  }
  function systemMarkup(item) {
    return `<li class="chat-msg sys"><div class="chat-meta"><b>시스템</b><time>${timeText(item.at)}</time></div><p>${esc(item.text)}</p></li>`;
  }
  function emptyText(ch) {
    if (tab === 'system') return '아직 시스템 알림이 없습니다.';
    if (tab === 'union' && ch.reason === 'no-union') return '가입한 연합이 없습니다.';
    if (tab === 'whisper') return '아직 귀속말이 없습니다.';
    return '아직 메시지가 없습니다. 첫 인사를 남겨 보세요.';
  }
  function render(keepScroll = false) {
    if (!panel) return;
    const isSystem = tab === 'system';
    const ch = isSystem ? null : channels[tab];
    const list = panel.querySelector('.chat-list');
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    panel.querySelectorAll('[data-chat-tab]').forEach(b => { const on = b.dataset.chatTab === tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
    countUnread();
    const unionSeen = Number(read().unionSeen) || 0, whisperSeen = Number(read().whisperSeen) || 0;
    const dot = (name, show) => { const el = panel.querySelector(`[data-chat-tab="${name}"] .chat-dot`); if (el) el.hidden = !show; };
    dot('union', tab !== 'union' && channels.union.messages.some(m => m.id > unionSeen && !m.mine && !blockedMessage(m)));
    dot('whisper', tab !== 'whisper' && channels.whisper.messages.some(m => m.id > whisperSeen && !m.mine && !blockedMessage(m)));
    panel.querySelector('[data-chat-tab="union"] small').textContent = channels.union.unionName || '';
    const form = panel.querySelector('.chat-form'), hintEl = panel.querySelector('.chat-hint'), toBar = panel.querySelector('.chat-whisper-to');
    form.hidden = isSystem;
    if (isSystem) {
      list.innerHTML = system.length ? [...system].reverse().map(systemMarkup).join('') : `<li class="chat-empty">${emptyText(null)}</li>`;
      hintEl.hidden = true; toBar.hidden = true;
      if (!keepScroll || nearBottom) list.scrollTop = list.scrollHeight;
      return;
    }
    list.innerHTML = !ch.loaded ? '<li class="chat-empty">불러오는 중입니다…</li>'
      : ch.messages.length ? ch.messages.map(messageMarkup).join('')
      : `<li class="chat-empty">${emptyText(ch)}</li>`;
    if (!keepScroll || nearBottom) list.scrollTop = list.scrollHeight;
    const hint = hintFor(tab, ch), input = panel.querySelector('[data-chat-input]'), send = panel.querySelector('[data-chat-send]');
    hintEl.textContent = hint;
    hintEl.hidden = !hint;
    toBar.hidden = tab !== 'whisper';
    if (tab === 'whisper') toBar.innerHTML = whisperTo ? `<span>받는 사람</span><b>${esc(whisperTo.name)}</b><button type="button" data-whisper-clear aria-label="받는 사람 지우기">×</button>` : '<span>받는 사람 없음</span>';
    const canType = ch.canWrite && !busy && (tab !== 'whisper' || Boolean(whisperTo));
    input.disabled = send.disabled = !canType;
    input.placeholder = !ch.canWrite ? '메시지를 보낼 수 없습니다'
      : tab === 'whisper' ? (whisperTo ? `${whisperTo.name}에게 보낼 귀속말` : '받는 사람을 먼저 고르세요')
      : tab === 'union' ? '연합원에게 보낼 메시지' : '모든 함장에게 보낼 메시지';
  }
  // 귀속말 받는 사람이 정해지지 않았으면 가장 최근에 주고받은 함장으로 맞춘다.
  function defaultWhisperTarget() {
    if (whisperTo) return;
    const list = channels.whisper.messages;
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i];
      const target = m.mine ? { id: m.toId, name: m.to } : { id: m.playerId, name: m.name };
      if (target.id && !M()?.isBlocked('player', target.id)) { whisperTo = target; return; }
    }
  }
  async function refresh() {
    try {
      if (tab === 'system') { render(true); return; }
      await pull(tab);
      if (tab === 'union' || tab === 'whisper') markSeen(tab);
      if (tab === 'whisper') defaultWhisperTarget();
      updateLine();
      render(true);
    } catch (error) {
      if (panel && !channels[tab].loaded) { panel.querySelector('.chat-list').innerHTML = `<li class="chat-empty">${esc(error?.status === 503 ? '채팅은 온라인 기능이 열린 뒤 이용할 수 있습니다.' : '채팅 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.')}</li>`; }
    }
  }
  // 전체·연합·귀속말을 서버 요청 한 번으로 받는다.
  async function pullAll() {
    const after = name => (channels[name].loaded ? channels[name].last : 0);
    try {
      const data = await call(`/chat?channel=all&after_global=${after('global')}&after_union=${after('union')}&after_whisper=${after('whisper')}`);
      for (const name of ['global', 'union', 'whisper']) if (data.channels?.[name]) applyChannel(name, data.channels[name]);
    } catch {}
    if (panel) { defaultWhisperTarget(); if (tab === 'union' || tab === 'whisper') markSeen(tab); render(true); }
    updateLine();
  }
  const deckVisible = () => Boolean(document.getElementById('command-deck')?.offsetParent);
  function schedule() {
    clearTimeout(timer);
    if (!online || document.hidden) return;
    timer = setTimeout(async () => {
      tick += 1;
      if (panel) {
        await refresh();
        if (tick % 6 === 0) await pullAll();   // 열려 있어도 다른 탭의 새 글은 가끔 확인한다
      } else if (deckVisible()) await pullAll();   // 함교 한 줄이 보일 때만 확인한다
      schedule();
    }, panel ? OPEN_EVERY : CLOSED_EVERY);
  }
  async function sendMessage() {
    const input = panel.querySelector('[data-chat-input]');
    const body = input.value.replace(/\s+/g, ' ').trim();
    if (!body || busy || tab === 'system') return;
    if ([...body].length > MAX_LEN) { toast(`메시지는 ${MAX_LEN}자까지 쓸 수 있습니다.`); return; }
    if (tab === 'whisper' && !whisperTo) { toast('귀속말을 받을 함장을 먼저 고르세요.'); return; }
    busy = true; render(true);
    try {
      await call('/chat', { method: 'POST', body: tab === 'whisper' ? { channel: 'whisper', to: whisperTo.id, body } : { channel: tab, body } });
      input.value = '';
      panel.querySelector('.chat-count').textContent = `0/${MAX_LEN}`;
      await pull(tab);
      if (tab === 'union' || tab === 'whisper') markSeen(tab);
      updateLine();
    } catch (error) {
      toast(error?.message || '메시지를 보내지 못했습니다.');
    } finally { busy = false; render(); input.focus(); }
  }
  function startWhisper(m) {
    if (!m?.playerId || m.mine) return;
    if (channels.whisper.reason === 'not-open') { toast('귀속말은 12월 17일부터 이용할 수 있습니다.'); return; }
    whisperTo = { id: m.playerId, name: m.name };
    tab = 'whisper'; write({ tab });
    render(); refresh();
    panel?.querySelector('[data-chat-input]')?.focus();
  }
  function open(which) {
    if (TABS.includes(which)) { tab = which; write({ tab }); }
    if (tab === 'whisper') defaultWhisperTarget();
    if (panel) { render(); return; }
    panel = document.createElement('div');
    panel.className = 'chat-panel';
    panel.innerHTML = `<section class="chat-card" role="dialog" aria-modal="true" aria-label="채팅">
      <header><div class="chat-tabs" role="tablist">${TABS.map(name => `<button type="button" role="tab" data-chat-tab="${name}">${TAB_LABEL[name]}<i class="chat-dot" hidden></i>${name === 'union' ? '<small></small>' : ''}</button>`).join('')}</div><button type="button" class="chat-close" aria-label="닫기">×</button></header>
      <ul class="chat-list" aria-live="polite"></ul>
      <p class="chat-hint" hidden></p>
      <div class="chat-whisper-to" hidden></div>
      <form class="chat-form"><input data-chat-input maxlength="${MAX_LEN}" autocomplete="off" enterkeyhint="send" aria-label="메시지"/><span class="chat-count">0/${MAX_LEN}</span><button type="submit" data-chat-send>전송</button></form>
      <p class="chat-rule">욕설·음란·혐오 표현, 개인정보, 광고·도배는 금지입니다. 메시지를 눌러 귀속말·신고·차단을 할 수 있습니다. 메시지는 7일 뒤 삭제되며, 귀속말은 신고되면 운영팀이 확인합니다.</p>
    </section>`;
    document.body.append(panel);
    document.body.classList.add('chat-open');
    const close = () => { panel?.remove(); panel = null; document.body.classList.remove('chat-open'); document.removeEventListener('keydown', onKey, true); updateLine(); schedule(); };
    const onKey = event => { if (event.key === 'Escape' && !document.querySelector('.mod-sheet')) { event.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    panel.addEventListener('click', event => {
      if (event.target === panel || event.target.closest('.chat-close')) { close(); return; }
      const t = event.target.closest('[data-chat-tab]');
      if (t) { tab = t.dataset.chatTab; write({ tab }); if (tab === 'whisper') defaultWhisperTarget(); render(); refresh(); return; }
      if (event.target.closest('[data-whisper-clear]')) { whisperTo = null; render(); panel.querySelector('[data-chat-input]')?.blur(); return; }
      const msg = event.target.closest('[data-chat-msg]');
      if (msg) {
        const m = channels[tab]?.messages.find(x => String(x.id) === msg.dataset.chatMsg);
        if (m) M()?.openMessage?.({ id: String(m.id), playerId: m.playerId, name: m.name, body: m.body, onWhisper: () => startWhisper(m) });
      }
    });
    panel.addEventListener('keydown', event => { if ((event.key === 'Enter' || event.key === ' ') && event.target.matches?.('[data-chat-msg]')) { event.preventDefault(); event.target.click(); } });
    panel.querySelector('.chat-form').addEventListener('submit', event => { event.preventDefault(); sendMessage(); });
    panel.querySelector('[data-chat-input]').addEventListener('input', event => { panel.querySelector('.chat-count').textContent = `${[...event.target.value].length}/${MAX_LEN}`; });
    render();
    refresh().then(() => pullAll());
    schedule();
  }

  // ── 시작: 서버 모드일 때만 함교 한 줄을 붙인다 ──
  async function start() {
    hookNotice();
    try { online = (await window.Online?.mode?.()) === 'server'; } catch { online = false; }
    if (!online) return;
    mountLine();
    await pullAll();
    schedule();
  }
  window.addEventListener('load', () => setTimeout(start, 7000));
  window.addEventListener('resize', placeLine);
  window.addEventListener('game-screen-changed', event => { if (event.detail?.screen === 'home') setTimeout(placeLine, 50); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(); });
  window.addEventListener('moderation-changed', () => { updateLine(); render(true); });
  window.openChat = which => { if (online) open(which); else toast('채팅은 온라인 기능이 열린 뒤 이용할 수 있습니다.'); };
})();
