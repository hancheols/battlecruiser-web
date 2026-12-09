// POST /api/coupon — 쿠폰 코드 사용. 본문: { code }
// 성공: { status: 'ok', title, items } (보상은 우편함으로 들어온다)  실패: { error: 사유, message } (사유는 _lib/coupons.js COUPON_ERRORS)
import { json, authenticate, allow, tooMany, clientKey } from '../_lib/util.js';
import { redeemCoupon, COUPON_ERRORS } from '../_lib/coupons.js';

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  const user = await authenticate(request, env);
  if (!user) return json({ error: 'unauthorized' }, 401);
  // 코드 대입을 막는다: 계정당·접속지당 시간당 횟수 제한(맞든 틀리든 센다).
  if (!(await allow(env, `coupon:${user.id}`, 20, 3600000))) return tooMany();
  if (!(await allow(env, `coupon-ip:${await clientKey(request, env)}`, 60, 3600000))) return tooMany();
  const body = await request.json().catch(() => null);
  let result;
  try { result = await redeemCoupon(env, user.id, body?.code); }
  catch (_) { return json({ error: 'unavailable', message: '지금은 쿠폰을 사용할 수 없습니다. 잠시 뒤 다시 시도해 주세요.' }, 503); }   // 표(0008)가 없을 때도 여기로 온다
  if (!result.ok) return json({ error: result.reason, message: COUPON_ERRORS[result.reason] || COUPON_ERRORS.invalid }, result.reason === 'invalid' ? 404 : 409);
  return json({ status: 'ok', title: result.title, items: result.items });
}
