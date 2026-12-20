// GET /api/account — 이 계정에 연결된 외부 계정 목록.
// POST /api/account — 구글 연동: { credential, action }
//   action 'link'   : 지금 게스트 계정에 구글 계정을 연결한다(이미 다른 계정에 연결돼 있으면 409 exists 와 그 계정 정보).
//   action 'switch' : 그 구글 계정에 연결된 기존 계정으로 전환한다(새 기기 로그인·계정 전환). 새 세션 비밀값을 돌려준다.
import { json, authenticate, allow, tooMany, clientKey, randomToken, sha256Hex } from '../_lib/util.js';
import { verifyGoogleIdToken, maskEmail } from '../_lib/google.js';

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  const user = await authenticate(request, env);
  if (!user) return json({ error: 'unauthorized' }, 401);
  let rows = [];
  try { rows = (await env.DB.prepare('SELECT provider, email_masked FROM identities WHERE user_id = ?1').bind(user.id).all()).results || []; } catch (_) {}
  return json({ identities: rows.map(row => ({ provider: row.provider, email: row.email_masked || '' })) });
}

// 계정을 지우기 전에 연합에서 뺀다. 연합장이었다면 가장 오래된 부연합장(없으면 연합원)에게 넘기고, 혼자였다면 연합을 지운다.
async function leaveUnionForDelete(env, userId) {
  try {
    const member = await env.DB.prepare('SELECT union_id, role FROM union_members WHERE user_id = ?1').bind(userId).first();
    if (!member) return;
    await env.DB.prepare('DELETE FROM union_members WHERE user_id = ?1').bind(userId).run();
    const heir = await env.DB.prepare("SELECT user_id FROM union_members WHERE union_id = ?1 ORDER BY CASE role WHEN 'officer' THEN 0 ELSE 1 END, joined_at LIMIT 1").bind(member.union_id).first();
    if (!heir) {
      await env.DB.prepare('DELETE FROM union_applications WHERE union_id = ?1').bind(member.union_id).run();
      await env.DB.prepare('DELETE FROM union_dev WHERE union_id = ?1').bind(member.union_id).run();
      await env.DB.prepare('DELETE FROM union_dev_focus WHERE union_id = ?1').bind(member.union_id).run();
      await env.DB.prepare('DELETE FROM unions WHERE id = ?1').bind(member.union_id).run();
      await env.DB.prepare('DELETE FROM union_help WHERE owner = ?1').bind(member.union_id).run();
    } else if (member.role === 'leader') {
      await env.DB.prepare('UPDATE union_members SET role = ?1 WHERE user_id = ?2').bind('leader', heir.user_id).run();
    }
  } catch (_) { /* 표가 아직 없으면 건너뛴다 */ }
}

// DELETE /api/account — 계정 삭제: 이 계정의 저장·연결된 외부 계정·세션·계정 자체를 지운다. 본문 { confirm: 'delete' } 가 있어야 한다.
// 같은 이용자의 다른 기기 세션도 함께 사라진다. 지운 뒤에는 되돌릴 수 없다.
export async function onRequestDelete({ request, env }) {
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  const user = await authenticate(request, env);
  if (!user) return json({ error: 'unauthorized' }, 401);
  if (!(await allow(env, `delete:${user.id}`, 5, 3600000))) return tooMany();
  const body = await request.json().catch(() => null);
  if (body?.confirm !== 'delete') return json({ error: 'confirm-required' }, 400);
  await leaveUnionForDelete(env, user.id);
  // 자식 표부터 지우고 계정 행을 마지막에 지운다(중간에 실패하면 다시 시도할 수 있다).
  for (const sql of [
    'DELETE FROM saves WHERE user_id = ?1',
    'DELETE FROM grants WHERE user_id = ?1',
    'DELETE FROM arena_matches WHERE user_id = ?1',
    'UPDATE arena_matches SET enemy_user_id = NULL WHERE enemy_user_id = ?1',
    'DELETE FROM arena_weeks WHERE user_id = ?1',
    'DELETE FROM arena_players WHERE user_id = ?1',
    'DELETE FROM union_applications WHERE user_id = ?1',
    'DELETE FROM rank_entries WHERE user_id = ?1',
    'DELETE FROM contribution_daily WHERE user_id = ?1',
    'DELETE FROM union_progress WHERE user_id = ?1',
    'DELETE FROM union_log WHERE user_id = ?1',
    'DELETE FROM union_help_given WHERE user_id = ?1 OR help_id IN (SELECT id FROM union_help WHERE owner = ?1)',
    'DELETE FROM union_help WHERE owner = ?1',
    'DELETE FROM union_cheer WHERE user_id = ?1',
    'DELETE FROM mine_fleets WHERE user_id = ?1',
    'DELETE FROM mine_raids WHERE user_id = ?1',
    'DELETE FROM mine_scores WHERE user_id = ?1',
    'DELETE FROM mine_battles WHERE user_id = ?1',
    'UPDATE mine_battles SET target_id = NULL WHERE target_id = ?1',
    'DELETE FROM mine_payouts WHERE user_id = ?1',
    'DELETE FROM season_rewards WHERE user_id = ?1',
    'DELETE FROM coupon_redemptions WHERE user_id = ?1',
    'DELETE FROM reports WHERE reporter_id = ?1',
    "DELETE FROM chat_messages WHERE channel = 'w:' || (SELECT public_id FROM players WHERE user_id = ?1)",
    'DELETE FROM chat_messages WHERE user_id = ?1',
    'DELETE FROM chat_bans WHERE user_id = ?1',
    'DELETE FROM players WHERE user_id = ?1',
    'DELETE FROM identities WHERE user_id = ?1',
    'DELETE FROM sessions WHERE user_id = ?1'
  ]) {
    try { await env.DB.prepare(sql).bind(user.id).run(); } catch (_) { /* 표가 아직 없으면 건너뛴다 */ }
  }
  try { await env.DB.prepare('DELETE FROM rate_limits WHERE bucket IN (?1, ?2, ?3)').bind(`load:${user.id}`, `save:${user.id}`, `delete:${user.id}`).run(); } catch (_) {}
  await env.DB.prepare('DELETE FROM users WHERE id = ?1').bind(user.id).run();
  return json({ status: 'deleted' });
}

export async function onRequestPost({ request, env, verifyOptions }) {
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  if (!env.GOOGLE_CLIENT_ID) return json({ error: 'google-not-configured' }, 503);
  if (!(await allow(env, `account:${await clientKey(request, env)}`, 30, 3600000))) return tooMany();
  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const action = body?.action;
  if (!['link', 'switch'].includes(action)) return json({ error: 'bad-request' }, 400);
  const google = await verifyGoogleIdToken(body.credential, { clientId: env.GOOGLE_CLIENT_ID, ...(verifyOptions || {}) });
  if (!google || !google.emailVerified) return json({ error: 'invalid-token' }, 401);
  const email = maskEmail(google.email);
  const existing = await env.DB.prepare('SELECT user_id FROM identities WHERE provider = ?1 AND subject = ?2').bind('google', google.subject).first();

  if (action === 'link') {
    const user = await authenticate(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);
    if (existing && existing.user_id === user.id) return json({ status: 'already', email });
    if (existing) {
      const save = await env.DB.prepare('SELECT revision, updated_at FROM saves WHERE user_id = ?1').bind(existing.user_id).first();
      return json({ status: 'exists', email, hasSave: !!save, updatedAt: save?.updated_at || null }, 409);
    }
    // 한 계정에는 구글 계정 하나만 연결한다.
    const already = await env.DB.prepare('SELECT subject FROM identities WHERE provider = ?1 AND user_id = ?2').bind('google', user.id).first();
    if (already) return json({ error: 'already-linked-other' }, 409);
    await env.DB.prepare('INSERT INTO identities (provider, subject, user_id, email_masked, created_at) VALUES (?1, ?2, ?3, ?4, ?5)').bind('google', google.subject, user.id, email, Date.now()).run();
    return json({ status: 'linked', email });
  }

  // switch: 연결된 기존 계정이 있어야 한다.
  if (!existing) return json({ error: 'no-account' }, 404);
  const secret = randomToken(32);
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?1, ?2, ?3)').bind(await sha256Hex(secret), existing.user_id, Date.now()).run();
  return json({ status: 'switched', id: existing.user_id, secret, email });
}
