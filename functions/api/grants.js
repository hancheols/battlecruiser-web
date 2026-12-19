// GET  /api/grants — 이 계정에 아직 전달되지 않은 지급 목록(웹 상점 구매, 운영자 보상).
// POST /api/grants — 전달 확인: { ids: [...] }. 게임이 우편함에 넣고 그 우편이 클라우드 저장에 올라간 뒤에 부른다.
//   회수는 같은 목록의 recalls 로 내려간다(환불·취소된 구매). 게임이 처리하고 저장한 뒤 ids 로 확인하며, 이미 써서 빼지 못한 수량은 shortages 로 알린다.
// 확인 전에는 몇 번이고 다시 내려가며, 게임 우편함은 같은 id 를 두 번 넣지 않는다.
import { json, authenticate, allow, tooMany } from '../_lib/util.js';
import { checkVoided } from '../_lib/playbilling.js';

const RECALL = 'recall-';

export async function onRequestGet({ request, env, waitUntil, playFetch }) {
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  const user = await authenticate(request, env);
  if (!user) return json({ error: 'unauthorized' }, 401);
  if (!(await allow(env, `grants:${user.id}`, 200, 3600000))) return tooMany();
  await checkVoided(env, waitUntil, playFetch);
  let rows = [];
  try {
    rows = (await env.DB.prepare('SELECT id, order_id, title, body, items, created_at FROM grants WHERE user_id = ?1 AND delivered_at IS NULL AND revoked_at IS NULL ORDER BY created_at LIMIT 50').bind(user.id).all()).results || [];
  } catch (_) { return json({ grants: [] }); }   // 표(마이그레이션 0004)가 아직 없으면 빈 목록
  // 보낸 곳: 시즌 랭킹 보상은 함대 사령부, 아레나 보상은 아레나 사령부, 결제 주문이면 웹 상점, 아니면 운영팀 보상.
  const senderOf = orderId => orderId?.startsWith('arena-tier-') ? '연합 사령부 · 축전' : orderId?.startsWith('arena-') ? '아레나 사령부' : orderId?.startsWith('season-') ? '함대 사령부 · 시즌 정산' : orderId?.startsWith('mine-') ? '토륨광산 점령' : orderId?.startsWith('coupon-') ? 'TimesWitch 쿠폰' : orderId?.startsWith('play-') ? '구글 플레이 구매' : orderId ? '공식 웹 상점' : 'TimesWitch 운영팀';
  const recalls = [];
  for (const row of rows.filter(item => item.order_id?.startsWith(RECALL))) {
    const origin = await env.DB.prepare('SELECT id, delivered_at FROM grants WHERE order_id = ?1').bind(`play-${row.order_id.slice(RECALL.length)}`).first();
    recalls.push({ id: row.id, grantId: origin?.id || null, delivered: !!origin?.delivered_at, amount: JSON.parse(row.items).lionToken, title: row.title, body: row.body });
  }
  return json({ recalls, grants: rows.filter(row => !row.order_id?.startsWith(RECALL)).map(row => ({ id: row.id, sender: senderOf(row.order_id), title: row.title, body: row.body, items: JSON.parse(row.items), createdAt: row.created_at })) });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  const user = await authenticate(request, env);
  if (!user) return json({ error: 'unauthorized' }, 401);
  if (!(await allow(env, `grants-ack:${user.id}`, 60, 3600000))) return tooMany();
  const body = await request.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? body.ids.filter(id => typeof id === 'string' && /^[0-9a-f]{24}$/.test(id)).slice(0, 50) : [];
  if (!ids.length) return json({ error: 'bad-request' }, 400);
  let delivered = 0;
  const now = Date.now();
  for (const id of ids) {
    const result = await env.DB.prepare('UPDATE grants SET delivered_at = ?1 WHERE id = ?2 AND user_id = ?3 AND delivered_at IS NULL').bind(now, id, user.id).run();
    const changed = Number(result?.meta?.changes) || 0;
    delivered += changed;
    // 이미 사용해 회수하지 못한 수량을 회수 기록에 남긴다(운영자 확인용).
    const short = Number(body.shortages?.[id]);
    if (changed && Number.isInteger(short) && short > 0 && short <= 1000000) await env.DB.prepare("UPDATE grants SET items = json_set(items, '$.short', ?1) WHERE id = ?2 AND user_id = ?3 AND order_id LIKE 'recall-%'").bind(short, id, user.id).run();
  }
  return json({ status: 'ok', delivered });
}
