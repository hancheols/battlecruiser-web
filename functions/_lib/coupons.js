// 쿠폰 사용: 코드·기한·한도·계정당 1회를 서버가 확인하고, 통과하면 보상을 지급함(우편)에 넣는다.
import { createGrant, cleanItems } from './grants.js';

export const COUPON_ERRORS = {
  invalid: '올바르지 않은 코드입니다.',
  'not-started': '아직 사용할 수 없는 코드입니다.',
  expired: '사용 기간이 지난 코드입니다.',
  used: '이미 사용한 코드입니다.',
  exhausted: '준비된 수량이 모두 소진된 코드입니다.',
  'google-required': '구글 계정을 연동한 뒤 사용할 수 있는 코드입니다.'
};

// 입력한 코드를 정리한다: 공백 제거, 대문자. 허용하지 않는 글자가 있으면 null.
export function normalizeCode(raw) {
  const code = String(raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
  return /^[A-Z0-9][A-Z0-9-]{1,31}$/.test(code) ? code : null;
}

// 반환: { ok: true, title, items } | { ok: false, reason }
export async function redeemCoupon(env, userId, rawCode, now = Date.now()) {
  const code = normalizeCode(rawCode);
  if (!code) return { ok: false, reason: 'invalid' };
  const coupon = await env.DB.prepare('SELECT code, title, body, items, starts_at, expires_at, max_uses, google_only, disabled FROM coupons WHERE code = ?1').bind(code).first();
  if (!coupon || coupon.disabled) return { ok: false, reason: 'invalid' };
  if (coupon.starts_at && now < coupon.starts_at) return { ok: false, reason: 'not-started' };
  if (coupon.expires_at && now >= coupon.expires_at) return { ok: false, reason: 'expired' };
  let items = null;
  try { items = cleanItems(JSON.parse(coupon.items)); } catch (_) { items = null; }
  if (!items) return { ok: false, reason: 'invalid' };
  if (coupon.google_only) {
    const linked = await env.DB.prepare('SELECT 1 AS ok FROM identities WHERE user_id = ?1 LIMIT 1').bind(userId).first();
    if (!linked) return { ok: false, reason: 'google-required' };
  }
  // 1) 이 계정의 사용 기록을 먼저 남긴다(이미 있으면 다른 요청이 쓴 것).
  const mark = await env.DB.prepare('INSERT OR IGNORE INTO coupon_redemptions (code, user_id, redeemed_at) VALUES (?1, ?2, ?3)').bind(code, userId, now).run();
  if (!mark?.meta?.changes) return { ok: false, reason: 'used' };
  const rollback = async countedUse => {
    await env.DB.prepare('DELETE FROM coupon_redemptions WHERE code = ?1 AND user_id = ?2').bind(code, userId).run();
    if (countedUse) await env.DB.prepare('UPDATE coupons SET used_count = used_count - 1 WHERE code = ?1 AND used_count > 0').bind(code).run();
  };
  // 2) 전체 사용 횟수를 한도 안에서만 올린다.
  const counted = await env.DB.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE code = ?1 AND (max_uses IS NULL OR used_count < max_uses)').bind(code).run();
  if (!counted?.meta?.changes) { await rollback(false); return { ok: false, reason: 'exhausted' }; }
  // 3) 보상을 우편으로 보낸다. 실패하면 기록을 되돌려 다시 시도할 수 있게 한다.
  try {
    await createGrant(env, { userId, orderId: `coupon-${code}-${userId}`, title: coupon.title, body: coupon.body, items });
  } catch (error) {
    await rollback(true);
    throw error;
  }
  return { ok: true, title: coupon.title, items };
}
