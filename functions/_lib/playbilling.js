// 구글 플레이 결제 확인: 서비스 계정으로 구글에 물어봐서 진짜 결제된 구매만 지급하고, 사용 완료(consume)와 환불을 처리한다.
// 비밀값 GOOGLE_PLAY_SERVICE_ACCOUNT(서비스 계정 JSON 전체)는 Cloudflare 비밀 변수에만 둔다. 오류 기록에 토큰이나 키를 넣지 않는다.
import { sha256Hex, allow } from './util.js';
import { createGrant } from './grants.js';

export const PACKAGE_NAME = 'kr.co.timeswitch.battlecruiser';
// Play Console 상품 ID → 사자증표 개수. 게임 상점(alien-shop.js TOKEN_PACKS)과 같은 구성이다.
export const PLAY_PRODUCTS = Object.fromEntries([1, 5, 10, 20, 25, 50, 100, 200, 450].map(amount => [`lion_token_${amount}`, amount]));

const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}/purchases`;
const DAY = 86400000;

export class PlayError extends Error {
  constructor(code, status = 0) { super(code); this.code = code; this.status = status; }
}

export function serviceAccount(env) {
  try {
    const value = JSON.parse(env.GOOGLE_PLAY_SERVICE_ACCOUNT || 'null');
    return value?.client_email && value?.private_key ? value : null;
  } catch (_) { return null; }
}

const base64Url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encodePart = value => base64Url(new TextEncoder().encode(JSON.stringify(value)));

let tokenCache = { email: '', token: '', expires: 0 };
async function accessToken(env, playFetch) {
  const account = serviceAccount(env);
  if (!account) throw new PlayError('not-configured');
  if (tokenCache.email === account.client_email && Date.now() < tokenCache.expires) return tokenCache.token;
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${encodePart({ alg: 'RS256', typ: 'JWT' })}.${encodePart({ iss: account.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  let signature;
  try {
    const der = Uint8Array.from(atob(account.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), char => char.charCodeAt(0));
    const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
  } catch (_) { throw new PlayError('bad-key'); }
  const response = await playFetch(TOKEN_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${base64Url(signature)}` }).toString()
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.access_token) throw new PlayError('auth-failed', response.status);
  tokenCache = { email: account.client_email, token: body.access_token, expires: Date.now() + Math.max(60, Number(body.expires_in) - 300 || 3000) * 1000 };
  return tokenCache.token;
}

async function google(env, playFetch, url, method = 'GET') {
  const token = await accessToken(env, playFetch);
  const response = await playFetch(url, { method, headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 401) tokenCache = { email: '', token: '', expires: 0 };
  if (!response.ok) throw new PlayError('google', response.status);
  return response.json().catch(() => ({}));
}

// 구매 확인 → 기록 → 우편 지급 → 사용 완료. 어느 단계에서 끊겨도 같은 토큰으로 다시 부르면 이어서 처리되고, 지급은 한 번만 된다.
// 돌려주는 값: { status: 'granted'|'pending'|'voided'|'invalid'|'other-account', amount?, consumed? }. 구글 장애·권한 오류는 PlayError.
export async function claimPurchase(env, userId, token, playFetch = fetch) {
  const hash = await sha256Hex(token);
  const find = () => env.DB.prepare('SELECT * FROM play_purchases WHERE token_hash = ?1').bind(hash).first();
  let row = await find();
  if (!row) {
    let purchase;
    try { purchase = await google(env, playFetch, `${API}/productsv2/tokens/${encodeURIComponent(token)}`); }
    catch (error) {
      if (error.code === 'google' && [400, 404, 410].includes(error.status)) return { status: 'invalid' };   // 구글이 모르는 구매
      throw error;
    }
    const state = purchase.purchaseStateContext?.purchaseState;
    if (state === 'PENDING') return { status: 'pending' };
    if (state !== 'PURCHASED') return { status: 'voided' };
    const items = purchase.productLineItem || [], item = items[0], detail = item?.productOfferDetails || {};
    // 상품은 게임이 보낸 값이 아니라 구글이 알려 준 값으로 정한다. 우리 서버만 사용 완료를 하므로, 기록 없이 이미 사용된 구매는 받지 않는다.
    const unit = Object.hasOwn(PLAY_PRODUCTS, item?.productId) ? PLAY_PRODUCTS[item.productId] : 0;
    if (items.length !== 1 || !unit || detail.consumptionState === 'CONSUMPTION_STATE_CONSUMED') return { status: 'invalid' };
    const quantity = Math.max(1, Math.floor(Number(detail.quantity) || 1));
    await env.DB.prepare('INSERT INTO play_purchases (token_hash, token, user_id, product_id, order_id, tokens, is_test, region, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) ON CONFLICT(token_hash) DO NOTHING')
      .bind(hash, token, userId, item.productId, purchase.orderId || null, unit * quantity, purchase.testPurchaseContext ? 1 : 0, purchase.regionCode || null, Date.now()).run();
    row = await find();
  }
  if (row.user_id !== userId) return { status: 'other-account' };
  if (row.voided_at) return { status: 'voided' };
  await createGrant(env, {
    userId, orderId: `play-${hash}`,
    title: `구글 플레이 구매 · 사자증표 ${row.tokens}개`,
    body: `구매하신 사자증표가 도착했습니다.\n${row.order_id ? `주문번호 ${row.order_id}\n` : ''}아래 수령 버튼을 눌러 받아 주세요.`,
    items: { lionToken: row.tokens }
  });
  let consumed = !!row.consumed_at;
  if (!consumed) {
    // 사용 완료를 알려야 같은 상품을 다시 살 수 있고, 3일 뒤 자동 환불되지 않는다. 실패하면 다음 접속 때 다시 한다.
    try {
      await google(env, playFetch, `${API}/products/${encodeURIComponent(row.product_id)}/tokens/${encodeURIComponent(token)}:consume`, 'POST');
      await env.DB.prepare('UPDATE play_purchases SET consumed_at = ?1 WHERE token_hash = ?2').bind(Date.now(), hash).run();
      consumed = true;
    } catch (error) { console.error('play-consume', error.code || 'error', error.status || 0); }
  }
  return { status: 'granted', amount: row.tokens, consumed };
}

// 최근 30일의 환불·취소를 구글에서 받아 온다. 아직 우편으로 나가지 않은 지급은 막고, 회수 기록(order_id = 'recall-' || token_hash)을 만든다.
// 회수는 게임이 /api/grants 에서 받아 처리한다: 받지 않은 우편은 지우고, 이미 받은 사자증표는 보유량에서 뺀다.
export async function syncVoided(env, playFetch = fetch) {
  let next = '', changed = 0;
  for (let page = 0; page < 5; page += 1) {
    const query = new URLSearchParams({ startTime: String(Date.now() - 30 * DAY + 60000), ...(next ? { token: next } : {}) });
    const body = await google(env, playFetch, `${API}/voidedpurchases?${query}`);
    for (const item of body.voidedPurchases || []) {
      if (!item?.purchaseToken) continue;
      const hash = await sha256Hex(item.purchaseToken);
      const row = await env.DB.prepare('SELECT voided_at FROM play_purchases WHERE token_hash = ?1').bind(hash).first();
      if (!row || row.voided_at) continue;
      const now = Date.now();
      const stopped = await env.DB.prepare('UPDATE grants SET revoked_at = ?1 WHERE order_id = ?2 AND delivered_at IS NULL AND revoked_at IS NULL').bind(now, `play-${hash}`).run();
      await createRecall(env, hash);
      const result = await env.DB.prepare('UPDATE play_purchases SET voided_at = ?1, voided_delivered = ?2 WHERE token_hash = ?3 AND voided_at IS NULL').bind(Number(item.voidedTimeMillis) || now, stopped?.meta?.changes ? 0 : 1, hash).run();
      changed += Number(result?.meta?.changes) || 0;
    }
    next = body.tokenPagination?.nextPageToken || '';
    if (!next) break;
  }
  return changed;
}

async function createRecall(env, hash) {
  const row = await env.DB.prepare('SELECT user_id, order_id, tokens FROM play_purchases WHERE token_hash = ?1').bind(hash).first();
  const alive = await env.DB.prepare('SELECT id FROM users WHERE id = ?1').bind(row.user_id).first();
  if (!alive) return;   // 이미 삭제된 계정: 거래 기록에만 남긴다
  await createGrant(env, {
    userId: row.user_id, orderId: `recall-${hash}`, title: '사자증표 회수 안내',
    body: `결제가 취소되거나 환불되어 해당 결제로 지급한 사자증표를 회수했습니다.${row.order_id ? `\n주문번호 ${row.order_id}` : ''}`,
    items: { lionToken: row.tokens }
  });
}

// 구글에 환불을 물어볼 때인지: 확인할 구매가 있고, 전체에서 10분에 한 번만(구글 요청 한도 보호).
export async function voidedDue(env) {
  if (!serviceAccount(env)) return false;
  try {
    if (!(await env.DB.prepare('SELECT token_hash FROM play_purchases WHERE voided_at IS NULL LIMIT 1').bind().first())) return false;
  } catch (_) { return false; }   // 표(0009)가 아직 없다
  return allow(env, 'play-voided-sync', 1, 600000);
}

// 때가 됐으면 환불을 확인한다. 응답을 늦추지 않도록 뒤에서 돌린다.
export async function checkVoided(env, waitUntil, playFetch) {
  if (!(await voidedDue(env))) return;
  const job = syncVoided(env, playFetch).catch(error => console.error('play-voided', error.code || 'error', error.status || 0));
  if (waitUntil) waitUntil(job); else await job;
}
