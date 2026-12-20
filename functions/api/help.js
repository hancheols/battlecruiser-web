// POST /api/help — 기술협력소. { action: 'sync', jobs } 내 진행 중인 일을 알리고 목록을 받는다 · { action: 'give', id, jobs } 연합원의 일에 협력한다
import { json, authenticate, allow, tooMany } from '../_lib/util.js';
import { notReady, fail, isMissingTable } from '../_lib/players.js';
import { settleDev } from '../_lib/contribution.js';
import { syncJobs, helpState, giveHelp, cheerState } from '../_lib/cooperation.js';

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  const user = await authenticate(request, env);
  if (!user) return json({ error: 'unauthorized' }, 401);
  if (!(await allow(env, `help:${user.id}`, 900, 3600000))) return tooMany();
  const text = await request.text();
  if (text.length > 4 * 1024) return json({ error: 'too-large' }, 413);
  let body;
  try { body = JSON.parse(text); } catch (_) { return json({ error: 'bad-json' }, 400); }
  if (!['sync', 'give'].includes(body?.action)) return json({ error: 'bad-request' }, 400);
  try {
    const unionId = (await env.DB.prepare('SELECT union_id FROM union_members WHERE user_id = ?1').bind(user.id).first())?.union_id || null;
    if (unionId) await settleDev(env, unionId);
    let saved = 0;
    if (body.action === 'give') {
      if (!unionId) return fail('가입한 연합이 없습니다.', 409, 'no-union');
      const result = await giveHelp(env, user.id, unionId, body.id);
      if (result.error) return fail(result.message, 409, result.error);
      saved = result.saved;
      await settleDev(env, unionId);
    } else await syncJobs(env, user.id, body.jobs);
    return json({ ...(await helpState(env, user.id, unionId)), cheer: unionId ? await cheerState(env, user.id, unionId) : null, saved });
  } catch (error) {
    if (isMissingTable(error)) return notReady();
    throw error;
  }
}
