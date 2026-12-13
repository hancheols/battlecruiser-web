// 저장 선택 창. 서버에 저장된 진행과 이 기기의 진행이 달라 자동 저장·우편 수령이 멈췄을 때(cloud-sync.js 의 'cloud-sync-conflict')
// 두 진행을 나란히 보여 주고 어느 쪽을 쓸지 고르게 한다. 고르지 않은 쪽은 이 기기에 백업으로 남는다.
// 어느 쪽이든 되돌릴 수 없으므로 한 번 더 눌러야 적용한다. [나중에] 를 누르면 닫히고 다음에 게임을 켤 때 다시 묻는다.
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const num = value => Number(value || 0).toLocaleString('ko-KR');
  const when = at => {
    if (!at) return '알 수 없음';
    const d = new Date(at), day = value => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
    const ago = Math.round((day(new Date()) - day(d)) / 86400000);
    return `${ago === 0 ? '오늘' : ago === 1 ? '어제' : `${d.getMonth() + 1}월 ${d.getDate()}일`} ${d.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}`;
  };
  let overlay = null, shownOnce = false, arming = '', view = null;

  const NAMES = { server: '서버 저장', device: '이 기기 진행' };
  const ACTIONS = { server: '서버 저장 불러오기', device: '이 기기 진행으로 계속하기' };
  const other = side => (side === 'server' ? 'device' : 'server');
  // 받침에 맞춰 조사를 고른다. 예) 관문 1개가, 골드 520이
  const josa = (word, withFinal, without) => {
    const last = String(word).slice(-1), code = last.charCodeAt(0) - 0xac00;
    const final = code >= 0 && code < 11172 ? code % 28 > 0 : '013678'.includes(last);
    return word + (final ? withFinal : without);
  };
  // 플레이할수록 늘기만 하는 값(진행)과, 쓰면 줄어드는 값(재화)을 나눈다. 추천은 진행을 먼저 보고 정한다.
  const PROGRESS = [
    { key: 'gates', label: '클리어한 관문', show: v => `${num(v)}개`, gap: n => `관문 ${num(n)}개` },
    { key: 'nightmare', label: '악몽 관문', show: v => `${num(v)}개`, gap: n => `악몽 관문 ${num(n)}개` },
    { key: 'ships', label: '보유 함선', show: v => `${num(v)}종`, gap: n => `함선 ${num(n)}종` },
    { key: 'growth', label: '함선 강화', show: (v, peer) => (v > peer ? '더 높음' : '더 낮음'), gap: () => '함선 강화' },
    { key: 'training', label: '함장 훈련', show: v => `합계 Lv.${num(v)}`, gap: n => `함장 훈련 ${num(n)}레벨` },
    { key: 'research', label: '무기 연구', show: v => `합계 ${num(v)}단계`, gap: n => `무기 연구 ${num(n)}단계` },
    { key: 'tokens', label: '누적 사자증표', show: v => `${num(v)}개`, gap: n => `누적 사자증표 ${num(n)}개` }
  ];
  const ASSETS = [
    { key: 'gold', label: '골드', show: num, gap: n => `골드 ${num(n)}` },
    { key: 'thorium', label: '토륨', show: num, gap: n => `토륨 ${num(n)}` },
    { key: 'lionToken', label: '사자증표', show: v => `${num(v)}개`, gap: n => `사자증표 ${num(n)}개` },
    { key: 'supplies', label: '안 받은 보급 우편', show: v => `${num(v)}통`, gap: n => `안 받은 보급 우편 ${num(n)}통` }
  ];
  const KEY_LABELS = [
    [/fleet-formation/, '편대 편성'], [/exploration-loot/, '물자창고 물품'], [/union/, '연합 활동'], [/arena/, '아레나 기록'], [/captain-mail/, '우편함'], [/campaign-stars|campaign-best|operation-star/, '관문 별점'],
    [/ship-enhancement|discovered-ships|ship-breakthrough/, '함선'], [/captain-training/, '함장 훈련'], [/tactical-weapon/, '무기 연구'], [/shop|token-pack|precision-pack|membership|first-token/, '상점 이용'], [/coupon/, '쿠폰 사용'], [/tutorial|guides|scenario/, '안내·이야기 진행']
  ];

  // 두 저장을 견줘 추천할 쪽과 이유, 표에 보일 줄을 정한다. 시험하기 쉽도록 화면과 떼어 둔다.
  function compare(details) {
    const sides = { server: details.server?.summary || {}, device: details.device || {} };
    const ahead = { server: [], device: [] }, assetAhead = { server: [], device: [] }, rows = [], same = [];
    const add = (metrics, bucket) => metrics.forEach(metric => {
      const s = Number(sides.server[metric.key]) || 0, d = Number(sides.device[metric.key]) || 0;
      if (s === d) { if (s || metric.key === 'gold') same.push(metric.label); return; }
      const best = s > d ? 'server' : 'device';
      bucket[best].push(metric.gap(Math.abs(s - d)));
      rows.push({ label: metric.label, server: metric.show(s, d), device: metric.show(d, s), best });
    });
    add(PROGRESS, ahead); add(ASSETS, assetAhead);
    const times = { server: Number(details.server?.updatedAt) || 0, device: Number(details.devicePlayedAt) || 0 };
    const newer = times.server && times.device && Math.abs(times.server - times.device) >= 60000 ? (times.server > times.device ? 'server' : 'device') : '';
    const nameDiffers = Boolean(sides.server.name && sides.device.name && sides.server.name !== sides.device.name);
    const list = items => items.slice(0, 3).join(', ');
    let pick = '', title = '', reason = '';
    if (nameDiffers) {
      title = '함장이 서로 달라요';
      reason = '서로 다른 함장의 진행입니다. 계속 키우고 싶은 함장 쪽을 골라 주세요.';
    } else if (ahead.server.length && ahead.device.length) {
      title = '서로 앞선 부분이 달라요';
      reason = `${NAMES.server}은 ${josa(list(ahead.server), '이', '가')}, ${NAMES.device}은 ${josa(list(ahead.device), '이', '가')} 더 앞서 있어요. 놓치기 아까운 쪽을 골라 주세요.`;
    } else if (ahead.server.length || ahead.device.length) {
      pick = ahead.server.length ? 'server' : 'device';
      reason = `${josa(list(ahead[pick]), '이', '가')} 더 앞서 있어요.`;
    } else if (newer) {
      pick = newer;
      reason = rows.length ? '관문과 함선은 똑같고, 이쪽이 더 최근에 플레이한 저장이에요.' : '진행은 똑같아요. 어느 쪽을 골라도 괜찮고, 이쪽이 더 최근 저장이에요.';
    } else if (Boolean(assetAhead.server.length) !== Boolean(assetAhead.device.length)) {
      pick = assetAhead.server.length ? 'server' : 'device';
      reason = `관문과 함선은 똑같고, ${josa(list(assetAhead[pick]), '이', '가')} 더 많아요.`;
    } else {
      pick = 'device';
      reason = rows.length ? '관문과 함선은 똑같아요. 지금 보고 있는 진행을 그대로 이어 가면 됩니다.' : '진행은 똑같아요. 어느 쪽을 골라도 괜찮고, 고민되면 지금 하던 진행을 이어 가면 됩니다.';
    }
    if (pick) title = `${NAMES[pick]}을 추천해요`;
    const shown = new Set(rows.map(row => row.label));
    const extras = [...new Set((details.differs || []).map(key => KEY_LABELS.find(([pattern]) => pattern.test(key))?.[1]).filter(Boolean))].filter(label => !shown.has(label) && !(label === '함선' && rows.some(row => /함선/.test(row.label))) && !(label === '우편함' && shown.has('안 받은 보급 우편')));
    return { sides, rows, same, extras, pick, title, reason, newer, times, nameDiffers, lost: { server: [...ahead.device, ...assetAhead.device], device: [...ahead.server, ...assetAhead.server] } };
  }
  window.CloudConflictCompare = compare;

  function close() { overlay?.remove(); overlay = null; arming = ''; window.removeEventListener('keydown', onKey, true); window.removeEventListener('click', onClick, true); }
  const onKey = event => { if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close(); } };

  const warning = kind => {
    const lost = view?.lost[kind] || [];
    return lost.length ? `${NAMES[other(kind)]}에만 있는 ${josa(lost.slice(0, 4).join(', '), '은', '는')} 이어지지 않아요. 괜찮으면 한 번 더 눌러 주세요.` : view?.nameDiffers ? `${NAMES[other(kind)]}의 함장으로는 이어지지 않아요. 괜찮으면 한 번 더 눌러 주세요.` : view?.extras.length ? `${josa(view.extras.join(', '), '은', '는')} ${NAMES[kind]} 기준으로 맞춰져요. 한 번 더 누르면 적용합니다.` : '놓치는 진행은 없어요. 한 번 더 누르면 적용합니다.';
  };
  const pickButton = kind => `<button type="button" class="cc-pick${view?.pick === kind ? ' best' : ''}" data-cc-pick="${kind}">${ACTIONS[kind]}</button>`;
  function resetPicks() {
    arming = '';
    overlay.querySelectorAll('[data-cc-pick]').forEach(button => { button.textContent = ACTIONS[button.dataset.ccPick]; button.classList.remove('arm', 'safe'); });
  }

  function paint(details) {
    if (!overlay) return;
    const body = overlay.querySelector('.cc-body');
    if (!details || details.status !== 'ok') {
      body.innerHTML = `<p class="cc-note">서버 저장을 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.</p><div class="cc-actions"><button type="button" class="cc-later" data-cc-later>나중에</button><button type="button" class="cc-pick" data-cc-retry>다시 시도</button></div>`;
      return;
    }
    if (details.server?.empty) {
      view = null;
      body.innerHTML = `<p class="cc-note">서버에 저장된 진행이 없습니다. 이 기기의 진행을 그대로 이어 가면 됩니다.</p><p class="cc-status" role="status" hidden></p><div class="cc-choices">${pickButton('device')}</div><div class="cc-actions"><button type="button" class="cc-later" data-cc-later>나중에</button></div>`;
      return;
    }
    view = compare(details);
    const { sides, rows, same, extras, pick, title, reason, newer, times, nameDiffers } = view;
    const line = (label, server, device, best) => `<tr><th scope="row">${label}</th><td class="${best === 'server' ? 'up' : ''}">${esc(server)}</td><td class="${best === 'device' ? 'up' : ''}">${esc(device)}</td></tr>`;
    const head = side => `<th scope="col" class="${pick === side ? 'best' : ''}">${pick === side ? '<em>추천</em>' : ''}${side === 'server' ? '서버 저장' : '이 기기'}</th>`;
    const stage = side => sides[side].stage || '시작 단계';
    const notes = [];
    if (same.length) notes.push(`<b>양쪽이 같은 것</b> ${esc(same.join(', '))}`);
    if (extras.length) notes.push(`<b>그 밖에 다른 것</b> ${esc(extras.join(', '))}`);
    body.innerHTML = `<section class="cc-verdict${pick ? ' has-pick' : ''}"><strong>${title}</strong><span>${esc(reason)}</span></section>
      <table class="cc-table"><thead><tr><td></td>${head('server')}${head('device')}</tr></thead><tbody>
        ${nameDiffers ? line('함장', sides.server.name, sides.device.name) : ''}
        ${line('마지막 플레이', when(times.server), when(times.device), newer)}
        ${line('진행 위치', stage('server'), stage('device'))}
        ${rows.map(row => line(row.label, row.server, row.device, row.best)).join('')}
      </tbody></table>
      ${notes.length ? `<p class="cc-notes">${notes.join('<br>')}</p>` : ''}
      <div class="cc-foot"><p class="cc-status" role="status" hidden></p>
      <div class="cc-choices">${pick ? pickButton(pick) + pickButton(other(pick)) : pickButton('server') + pickButton('device')}</div>
      <div class="cc-actions"><span>고르지 않은 쪽도 이 기기에 백업으로 남습니다.</span><button type="button" class="cc-later" data-cc-later>나중에</button></div></div>`;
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
      setStatus(result.status === 'loaded' ? '서버 저장을 불러왔습니다. 화면을 새로 불러옵니다.' : '이 기기 진행으로 이어 갑니다.');
      if (result.reload) { setTimeout(() => location.reload(), 900); return; }
      window.notice?.('저장을 맞췄습니다. 자동 저장과 우편 수령이 다시 시작됩니다.');
      setTimeout(close, 900);
      return;
    }
    buttons.forEach(button => { button.disabled = false; });
    resetPicks();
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
      // 첫 번째 누름: 무엇을 놓치게 되는지 알려 주고 한 번 더 누르게 한다.
      resetPicks();
      arming = kind;
      pick.classList.add('arm');
      pick.classList.toggle('safe', !view || !view.lost[kind].length && !view.nameDiffers);
      pick.textContent = '한 번 더 누르면 적용';
      setStatus(warning(kind));
      return;
    }
    apply(kind);
  }

  function open() {
    if (overlay || !window.cloudSync?.resolveConflict) return;
    shownOnce = true;
    overlay = document.createElement('div');
    overlay.className = 'cc-overlay';
    overlay.innerHTML = `<div class="cc-card-wrap" role="dialog" aria-modal="true" aria-label="저장 데이터 선택"><header><small>CLOUD SAVE</small><h2>어느 진행으로 이어 갈까요?</h2></header><p class="cc-lead">서버에 저장된 진행과 이 기기의 진행이 달라요. 고를 때까지 <strong>자동 저장과 보급 우편이 멈춥니다.</strong></p><div class="cc-body"></div></div>`;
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
