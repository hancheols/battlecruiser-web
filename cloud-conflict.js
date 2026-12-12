// 저장 충돌 안내 창. 클라우드에 저장된 진행과 이 기기의 진행이 달라 자동 저장·우편 수령이 멈췄을 때(cloud-sync.js 의 'cloud-sync-conflict')
// 두 진행을 나란히 보여 주고 어느 쪽을 쓸지 고르게 한다. 고르지 않은 쪽은 이 기기에 백업으로 남는다.
// 어느 쪽이든 되돌릴 수 없으므로 한 번 더 눌러야 적용한다. [나중에] 를 누르면 닫히고 다음에 게임을 켤 때 다시 묻는다.
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const num = value => (value === null || value === undefined ? '정보 없음' : Number(value).toLocaleString('ko-KR'));
  const when = at => {
    if (!at) return '';
    const d = new Date(at);
    return `${d.getMonth() + 1}월 ${d.getDate()}일 ${d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`;
  };
  let overlay = null, shownOnce = false, arming = '';

  const rows = summary => summary
    ? `<li><span>함장</span><b>${esc(summary.name || '정보 없음')}</b></li><li><span>클리어 관문</span><b>${num(summary.gates)}</b></li><li><span>누적 사자증표</span><b>${num(summary.tokens)}</b></li><li><span>골드</span><b>${num(summary.gold)}</b></li>`
    : '<li><span>저장된 내용이 없습니다</span></li>';

  function card(kind, title, sub, summary, action) {
    return `<section class="cc-card ${kind}"><h3>${title}</h3><small>${esc(sub)}</small><ul>${rows(summary)}</ul><button type="button" class="cc-pick" data-cc-pick="${kind}">${action}</button></section>`;
  }

  function close() { overlay?.remove(); overlay = null; arming = ''; window.removeEventListener('keydown', onKey, true); window.removeEventListener('click', onClick, true); }
  const onKey = event => { if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close(); } };

  function paint(details) {
    if (!overlay) return;
    const body = overlay.querySelector('.cc-body');
    if (!details || details.status !== 'ok') {
      body.innerHTML = `<p class="cc-note">클라우드 저장을 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.</p><div class="cc-actions"><button type="button" class="cc-pick" data-cc-retry>다시 시도</button><button type="button" class="cc-later" data-cc-later>나중에</button></div>`;
      return;
    }
    const server = details.server || {};
    body.innerHTML = `<div class="cc-cards">
        ${server.empty ? '' : card('server', '클라우드 저장', server.updatedAt ? `마지막 저장 ${when(server.updatedAt)}` : '다른 기기나 이전 저장', server.summary, '클라우드 저장 불러오기')}
        ${card('device', '이 기기 저장', '지금 이 기기에 있는 진행', details.device, '이 기기 저장으로 덮어쓰기')}
      </div>
      <p class="cc-note">고르지 않은 쪽은 이 기기에 백업으로 남습니다. 선택한 뒤에는 자동 저장과 우편 수령이 다시 시작됩니다.</p>
      <p class="cc-status" role="status" hidden></p>
      <div class="cc-actions"><button type="button" class="cc-later" data-cc-later>나중에</button></div>`;
  }

  async function load() {
    const body = overlay?.querySelector('.cc-body');
    if (body) body.innerHTML = '<p class="cc-note">저장 정보를 확인하는 중입니다…</p>';
    paint(await window.cloudSync?.conflictDetails?.());
  }

  function setStatus(text) {
    const el = overlay?.querySelector('.cc-status');
    if (el) { el.textContent = text; el.hidden = !text; }
  }

  async function apply(kind) {
    const buttons = overlay.querySelectorAll('button');
    buttons.forEach(button => { button.disabled = true; });
    setStatus('적용하는 중입니다…');
    const result = await window.cloudSync.resolveConflict(kind === 'server' ? 'server' : 'device');
    if (result?.status === 'loaded' || result?.status === 'overwritten') {
      setStatus(result.status === 'loaded' ? '클라우드 저장을 불러왔습니다. 화면을 새로 불러옵니다.' : '이 기기 저장으로 덮어썼습니다.');
      if (result.reload) { setTimeout(() => location.reload(), 900); return; }
      window.notice?.('저장을 맞췄습니다. 자동 저장과 우편 수령이 다시 시작됩니다.');
      setTimeout(close, 900);
      return;
    }
    buttons.forEach(button => { button.disabled = false; });
    arming = '';
    overlay.querySelectorAll('[data-cc-pick]').forEach(button => { button.textContent = button.dataset.ccPick === 'server' ? '클라우드 저장 불러오기' : '이 기기 저장으로 덮어쓰기'; button.classList.remove('arm'); });
    setStatus(result?.error === 'backup-failed' ? '이 기기에 백업을 남길 공간이 부족해 적용하지 못했습니다. 저장 공간을 확보한 뒤 다시 시도해 주세요.' : '적용하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }

  // 튜토리얼은 문서 단계에서 안내 밖의 누름을 모두 막는다. 그보다 먼저(창 단계) 받아야 이 창의 버튼이 눌린다.
  function onClick(event) {
    if (!overlay?.contains(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.target.closest('[data-cc-later]:not(:disabled)')) { close(); return; }
    if (event.target.closest('[data-cc-retry]')) { load(); return; }
    const pick = event.target.closest('[data-cc-pick]');
    if (!pick || pick.disabled) return;
    const kind = pick.dataset.ccPick;
    if (arming !== kind) {
      // 첫 번째 누름: 되돌릴 수 없다는 경고와 함께 확인을 요구한다.
      arming = kind;
      overlay.querySelectorAll('[data-cc-pick]').forEach(button => { const on = button.dataset.ccPick === kind; button.classList.toggle('arm', on); button.textContent = on ? (kind === 'server' ? '한 번 더 누르면 이 기기 진행이 바뀝니다' : '한 번 더 누르면 클라우드 진행이 바뀝니다') : (button.dataset.ccPick === 'server' ? '클라우드 저장 불러오기' : '이 기기 저장으로 덮어쓰기'); });
      return;
    }
    apply(kind);
  }

  function open() {
    if (overlay || !window.cloudSync?.resolveConflict) return;
    shownOnce = true;
    overlay = document.createElement('div');
    overlay.className = 'cc-overlay';
    overlay.innerHTML = `<div class="cc-card-wrap" role="dialog" aria-modal="true" aria-label="저장 데이터 선택"><header><small>CLOUD SAVE</small><h2>저장 데이터가 서로 달라요</h2></header><p class="cc-lead">클라우드에 저장된 진행과 이 기기의 진행이 달라서 <strong>자동 저장과 운영팀 우편 수령이 멈춰 있어요.</strong> 어느 쪽을 쓸지 골라 주세요.</p><div class="cc-body"></div></div>`;
    overlay.setAttribute('popover', 'manual');   // 최상위 층에 올려 튜토리얼·시나리오 대화창보다 위에 보인다(exit-guard.js 와 같은 방식)
    document.body.append(overlay);
    try { overlay.showPopover(); } catch { overlay.removeAttribute('popover'); }
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('click', onClick, true);
    load();
  }
  window.openCloudConflict = open;

  // 소개 영상·타이틀·전투 중에는 띄우지 않고, 끝난 뒤에 보여 준다.
  const shown = el => Boolean(el && el.getClientRects().length);
  const held = () => Boolean(document.querySelector('#intro-video, #battle.active, dialog[open]')) || shown(document.getElementById('title-screen'));
  let waiting = 0;
  function ask() {
    if (shownOnce || waiting) return;
    waiting = setInterval(() => {
      if (!shownOnce && window.cloudSync?.status?.().conflict && held()) return;
      clearInterval(waiting); waiting = 0;
      if (!shownOnce && window.cloudSync?.status?.().conflict) open();
    }, 1200);
  }
  window.addEventListener('cloud-sync-conflict', ask);
  window.addEventListener('load', () => setTimeout(ask, 4000));
})();
