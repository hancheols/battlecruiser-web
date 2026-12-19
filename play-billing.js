// 구글 플레이 결제: Play 스토어에서 설치한 안드로이드 앱 안에서만 동작한다(브라우저에는 결제 서비스가 없다).
// 결제가 끝나면 구매 토큰을 서버(/api/play)에 보내고, 서버가 구글에 확인한 뒤 우편으로 지급한다. 기기에서 직접 재화를 넣지 않는다.
// 결제 뒤 통신이 끊겨도, 다음 접속 때 아직 처리되지 않은 구매를 찾아 다시 보낸다.
(() => {
  'use strict';
  const PLAY = 'https://play.google.com/billing';
  const GATE_TTL = 60000;
  const RESTORE_GAP = 15000;
  const skuOf = amount => `lion_token_${amount}`;

  let servicePromise = null;
  let gate = { open: false, problem: '', at: 0, account: null };
  let details = new Map();
  let buying = false;
  let restoring = null;
  let lastRestore = 0;

  const account = () => window.cloudSync?.status?.().guestId || null;
  // 앱 안이면 결제 서비스를, 아니면 null 을 준다.
  function service() {
    if (typeof window.getDigitalGoodsService !== 'function' || typeof window.PaymentRequest !== 'function') return Promise.resolve(null);
    servicePromise ||= window.getDigitalGoodsService(PLAY).catch(() => { servicePromise = null; return null; });
    return servicePromise;
  }
  async function loadGate() {
    if (gate.at && gate.account === account() && Date.now() - gate.at < GATE_TTL) return gate.open;
    // check=1: 시험 계정이면 서버가 구글 연결과 권한까지 점검한 결과를 함께 준다(다른 계정에는 아무 영향 없음).
    const data = await window.Online.call('/play?check=1');
    gate = { open: data.open === true, problem: data.check && data.check !== 'ok' ? data.check : '', at: Date.now(), account: account() };
    return gate.open;
  }

  // 상품 하나를 지금 살 수 있는지: { state: 'ready'|'closed'|'not-app'|'offline'|'no-item'|'problem', price }
  async function info(amount) {
    let open;
    try { open = await loadGate(); } catch (_) { return { state: 'offline' }; }
    if (gate.problem) return { state: 'problem', detail: gate.problem };
    if (!open) return { state: 'closed' };
    const play = await service();
    if (!play) return { state: 'not-app' };
    const sku = skuOf(amount);
    if (!details.has(sku)) {
      try { for (const item of await play.getDetails([sku])) details.set(item.itemId, item); } catch (_) { return { state: 'offline' }; }
    }
    const item = details.get(sku);
    if (!item) return { state: 'no-item' };
    let price = `${item.price.value} ${item.price.currency}`;
    try { price = new Intl.NumberFormat('ko-KR', { style: 'currency', currency: item.price.currency }).format(Number(item.price.value)); } catch (_) {}
    return { state: 'ready', price };
  }

  async function claim(purchaseToken) {
    const result = await window.Online.call('/play', { method: 'POST', body: { purchaseToken } });
    if (result.status === 'granted') window.cloudSync?.checkGrants?.();
    return result;
  }

  // 구매. info() 가 ready 를 준 뒤 누른 순간에 바로 불러야 한다(결제창은 사용자가 누른 직후에만 열린다).
  // 돌려주는 값: { status: 'granted'|'pending'|'cancelled'|'later'|'failed', message }
  async function buy(amount) {
    if (buying) return { status: 'busy', message: '결제를 진행하고 있습니다.' };
    buying = true;
    const owner = account();
    try {
      let response;
      try {
        response = await new PaymentRequest([{ supportedMethods: PLAY, data: { sku: skuOf(amount) } }], { total: { label: '사자증표', amount: { currency: 'KRW', value: '0' } } }).show();
      } catch (error) {
        if (error?.name === 'AbortError') {
          restore(true);   // 이미 결제했지만 처리되지 않은 구매가 남아 있으면 구글이 새 결제를 막으므로 함께 확인한다
          return { status: 'cancelled', message: '결제를 취소했습니다.' };
        }
        return { status: 'failed', message: '결제창을 열지 못했습니다. 잠시 후 다시 시도해 주세요.' };
      }
      const token = response.details?.purchaseToken;
      let result;
      try {
        if (!token || account() !== owner) throw Object.assign(new Error('no-token'), { status: 0 });
        result = await claim(token);
      } catch (error) {
        const refused = error.status === 404 || error.status === 409;
        await response.complete(refused ? 'fail' : 'unknown').catch(() => {});
        lastRestore = 0;
        return refused ? { status: 'failed', message: error.message } : { status: 'later', message: '결제 확인이 늦어지고 있습니다. 다시 결제하지 마세요. 확인되면 우편함으로 자동 지급됩니다.' };
      }
      await response.complete('success').catch(() => {});
      if (result.status === 'pending') return { status: 'pending', message: result.message };
      return { status: 'granted', message: `사자증표 ${result.amount}개를 우편함으로 보냈습니다.` };
    } finally { buying = false; }
  }

  // 결제는 됐지만 지급이 끝나지 않은 구매를 찾아 서버에 다시 보낸다. 서버가 사용 완료를 처리하면 목록에서 사라진다.
  function restore(force = false) {
    if (restoring || !force && Date.now() - lastRestore < RESTORE_GAP) return restoring || Promise.resolve(0);
    lastRestore = Date.now();
    restoring = (async () => {
      const play = await service();
      if (!play || !account()) return 0;
      let done = 0;
      for (const purchase of await play.listPurchases()) {
        if (!/^lion_token_\d+$/.test(purchase.itemId)) continue;
        try { if ((await claim(purchase.purchaseToken)).status === 'granted') done += 1; } catch (_) { /* 다음 접속 때 다시 */ }
      }
      return done;
    })().catch(() => 0).finally(() => { restoring = null; });
    return restoring;
  }

  window.PlayBilling = { info, buy, restore };
  if (typeof window.getDigitalGoodsService === 'function') {
    // 계정이 준비된 뒤 한 번, 그리고 앱으로 돌아올 때마다(승인 대기 결제 등) 확인한다.
    window.addEventListener('load', async () => { try { await window.Online?.ready?.(); } catch (_) {} restore(true); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !buying) restore(); });
  }
})();
