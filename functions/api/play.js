// GET  /api/play — 이 계정에서 구글 플레이 결제를 열지: { open, tester, products }
//      ?check=1 은 시험 계정(PLAY_TESTERS)만: 서비스 계정과 구글 권한이 맞는지 결제 없이 확인해 { check: 'ok' | 사유 } 를 더한다.
// POST /api/play — 구매 확인과 지급: { purchaseToken }. 판매를 닫아 둔 때라도 이미 결제된 구매는 항상 처리한다.
// 환경 변수: PLAY_BILLING_OPEN='on' 이면 모두에게, 아니면 PLAY_TESTERS(게임 계정 번호를 쉼표로)에만 구매 버튼이 열린다.
import { json, authenticate, allow, tooMany } from '../_lib/util.js';
import { PLAY_PRODUCTS, serviceAccount, claimPurchase, syncVoided, voidedDue } from '../_lib/playbilling.js';

const isTester = (env, userId) => String(env.PLAY_TESTERS || '').split(',').map(id => id.trim()).includes(userId);

export async function onRequestGet({ request, env, waitUntil, playFetch }) {
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  const user = await authenticate(request, env);
  if (!user) return json({ error: 'unauthorized' }, 401);
  if (!(await allow(env, `play-get:${user.id}`, 120, 3600000))) return tooMany();
  const tester = isTester(env, user.id);
  let ready = !!serviceAccount(env), tableReady = true;
  // 기록 표(0009)가 없으면 결제를 받지 않는다: 돈만 나가고 지급하지 못하는 일을 막는다.
  try { await env.DB.prepare('SELECT token_hash FROM play_purchases LIMIT 1').bind().first(); } catch (_) { ready = false; tableReady = false; }
  const out = { open: ready && (env.PLAY_BILLING_OPEN === 'on' || tester), tester, products: PLAY_PRODUCTS };
  if (tester && new URL(request.url).searchParams.get('check') === '1') {
    if (!serviceAccount(env)) out.check = 'not-configured';
    else if (!tableReady) out.check = 'no-table';
    else { try { await syncVoided(env, playFetch); out.check = 'ok'; } catch (error) { out.check = `${error.code || 'error'}${error.status ? `-${error.status}` : ''}`; } }
  } else if (ready && await voidedDue(env)) {
    const job = syncVoided(env, playFetch).catch(error => console.error('play-voided', error.code || 'error', error.status || 0));
    if (waitUntil) waitUntil(job); else await job;
  }
  return json(out);
}

const MESSAGES = {
  pending: [202, '결제 승인을 기다리고 있습니다. 승인되면 우편함으로 지급됩니다.'],
  voided: [409, '취소되었거나 환불된 구매입니다.'],
  invalid: [404, '구글 플레이에서 확인할 수 없는 구매입니다.'],
  'other-account': [409, '다른 게임 계정으로 이미 지급된 구매입니다.']
};

export async function onRequestPost({ request, env, playFetch }) {
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  const user = await authenticate(request, env);
  if (!user) return json({ error: 'unauthorized' }, 401);
  if (!(await allow(env, `play:${user.id}`, 60, 3600000))) return tooMany();
  const body = await request.json().catch(() => null);
  const token = body?.purchaseToken;
  if (typeof token !== 'string' || token.length < 10 || token.length > 2000 || !/^[\w.~:-]+$/.test(token)) return json({ error: 'bad-request' }, 400);
  let result;
  try { result = await claimPurchase(env, user.id, token, playFetch); }
  catch (error) {
    console.error('play-claim', error.code || 'error', error.status || 0);
    return json({ error: 'unavailable', message: '결제 확인이 늦어지고 있습니다. 게임에 다시 접속하면 자동으로 지급됩니다.' }, 503);
  }
  if (result.status === 'granted') return json({ status: 'granted', amount: result.amount, consumed: result.consumed });
  const [status, message] = MESSAGES[result.status];
  return json(result.status === 'pending' ? { status: 'pending', message } : { error: result.status, message }, status);
}
