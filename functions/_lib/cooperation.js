// 기술협력소(협력으로 시간 단축)와 연합 격려. 숫자는 이 파일의 규칙표만 고치면 된다.
import { day } from './arena-rules.js';
import { isMissingTable, hasBannedWord } from './players.js';

// 표(0010)가 아직 없으면 협력·격려만 빈 값으로 두고 연합 화면은 그대로 쓴다.
export const soft = async (work, fallback) => { try { return await work(); } catch (error) { if (isMissingTable(error)) return fallback; throw error; } };

// 협력 1명당 처음 걸리는 시간의 per 만큼 줄어든다. max 명까지. 게임(union-help.js)의 RULES 와 같은 값이어야 한다.
export const HELP_RULES = {
  weapon: { per: .05, max: 10 },     // 무기 연구: 최대 50%
  dev: { per: .03, max: 10 },        // 연합 연구: 최대 30%
  dispatch: { per: .02, max: 10 }    // 함대파견: 최대 20%(보상이 시간과 직결되므로 가장 작게)
};
const HOUR = 3600000;
export const DISPATCH_MS = 8 * HOUR;
const WEAPON_MAX_MINUTES = 120;
export const devWorkMs = nextLevel => 2 * HOUR * nextLevel;   // 연합 연구 n단계: 2시간 × n
const REGION_NAMES = { mars: '화성', titan: '타이탄', oort1: '오르트구름 지역1', oort2: '오르트구름 지역2', oort3: '오르트구름 지역3', oort4: '오르트구름 지역4', oort5: '오르트구름 지역5' };
const FIELD_NAMES = { cannon: '함포', missile: '미사일', electric: '전기', laser: '레이저포', piercing: '관통레이저', carrier: '함재기', defense: '방어모듈', frigate: '프리깃' };

const kindOf = slot => String(slot).split(':')[0];
export const workMs = row => { const rule = HELP_RULES[kindOf(row.slot)]; return Math.round(row.base_ms * (1 - rule.per * Math.min(rule.max, row.helps))); };
export const leftMs = (row, now) => row.started_at + workMs(row) - now;

// 게임이 보낸 진행 중인 일을 정리한다. 이름은 서버가 아는 말로만 만든다(다른 연합원에게 보이므로).
function cleanJob(kind, job) {
  if (!job || typeof job !== 'object') return null;
  const key = String(job.key ?? '');
  if (!/^\d{1,16}$/.test(key)) return null;
  let label, base;
  if (kind === 'dispatch') {
    if (!Object.hasOwn(REGION_NAMES, job.region || '')) return null;
    label = `${REGION_NAMES[job.region]} 파견`; base = DISPATCH_MS;
  } else {
    const minutes = Math.floor(Number(job.minutes));
    if (!Object.hasOwn(FIELD_NAMES, job.field || '') || !(minutes >= 1 && minutes <= WEAPON_MAX_MINUTES)) return null;
    const tech = String(job.tech ?? '').trim();
    label = FIELD_NAMES[job.field] + (/^[가-힣A-Za-z0-9 ·.&-]{1,24}$/.test(tech) && !hasBannedWord(tech) ? ` · ${tech}` : ''); base = minutes * 60000;
  }
  return { key, label, base, elapsed: Math.min(base, Math.max(0, Math.floor(Number(job.elapsed)) || 0)) };
}
export const dropHelp = (env, id) => env.DB.batch([
  env.DB.prepare('DELETE FROM union_help_given WHERE help_id = ?1').bind(id),
  env.DB.prepare('DELETE FROM union_help WHERE id = ?1').bind(id)
]);
export const openHelp = (env, { owner, slot, key, label, startedAt, base }) => env.DB.prepare('INSERT INTO union_help (owner, slot, job_key, label, started_at, base_ms) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(owner, slot) DO NOTHING').bind(owner, slot, key, label, startedAt, base).run();

// 내 무기 연구·함대파견을 게임이 알려 준 상태에 맞춘다. 없어진 일은 지우고, 새로 시작한 일은 목록에 올린다.
export async function syncJobs(env, userId, jobs, now = Date.now()) {
  const rows = (await env.DB.prepare('SELECT id, slot, job_key FROM union_help WHERE owner = ?1').bind(userId).all()).results || [];
  for (const kind of ['weapon', 'dispatch']) {
    const row = rows.find(item => item.slot === kind), job = cleanJob(kind, jobs?.[kind]);
    if (row && row.job_key === job?.key) continue;
    if (row) await dropHelp(env, row.id);
    if (job) await openHelp(env, { owner: userId, slot: kind, key: job.key, label: job.label, startedAt: now - job.elapsed, base: job.base });
  }
}

// 연합원 모두의 진행 중인 일과 연합 연구. 남은 시간은 서버 시계로 계산해 보낸다(기기 시계가 달라도 맞게).
export async function helpState(env, userId, unionId, now = Date.now()) {
  const mineRows = (await env.DB.prepare('SELECT slot, job_key, helps FROM union_help WHERE owner = ?1').bind(userId).all()).results || [];
  const mine = Object.fromEntries(mineRows.map(row => [row.slot, { key: row.job_key, helps: row.helps }]));
  if (!unionId) return { union: false, mine, list: [] };
  const rows = (await env.DB.prepare(`SELECT h.*, p.public_id, p.name, EXISTS (SELECT 1 FROM union_help_given g WHERE g.help_id = h.id AND g.user_id = ?1) AS helped
    FROM union_help h LEFT JOIN union_members m ON m.user_id = h.owner LEFT JOIN players p ON p.user_id = h.owner
    WHERE m.union_id = ?2 OR h.owner = ?2`).bind(userId, unionId).all()).results || [];
  const list = rows.map(row => {
    const kind = kindOf(row.slot);
    return { id: row.id, kind, label: row.label, playerId: row.public_id || null, name: kind === 'dev' ? null : row.name, self: row.owner === userId, helped: Boolean(row.helped), helps: row.helps, max: HELP_RULES[kind].max, total: workMs(row), left: leftMs(row, now) };
  }).filter(item => item.left > 0).sort((a, b) => a.left - b.left);
  return { union: true, mine, list };
}

export async function giveHelp(env, userId, unionId, id, now = Date.now()) {
  const row = await env.DB.prepare('SELECT h.* FROM union_help h LEFT JOIN union_members m ON m.user_id = h.owner WHERE h.id = ?1 AND (m.union_id = ?2 OR h.owner = ?2)').bind(Math.floor(Number(id)) || 0, unionId).first();
  if (!row || leftMs(row, now) <= 0) return { error: 'finished', message: '이미 끝난 요청입니다.' };
  if (row.owner === userId) return { error: 'own', message: '내 요청에는 협력할 수 없습니다.' };
  const max = HELP_RULES[kindOf(row.slot)].max;
  if (row.helps >= max) return { error: 'full', message: '협력 인원이 모두 찼습니다.' };
  const marked = await env.DB.prepare('INSERT INTO union_help_given (help_id, user_id, created_at) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING').bind(row.id, userId, now).run();
  if (!marked?.meta?.changes) return { error: 'already', message: '이미 협력한 요청입니다.' };
  const added = await env.DB.prepare('UPDATE union_help SET helps = helps + 1 WHERE id = ?1 AND helps < ?2').bind(row.id, max).run();
  if (!added?.meta?.changes) {
    await env.DB.prepare('DELETE FROM union_help_given WHERE help_id = ?1 AND user_id = ?2').bind(row.id, userId).run();
    return { error: 'full', message: '협력 인원이 모두 찼습니다.' };
  }
  return { saved: workMs(row) - workMs({ ...row, helps: row.helps + 1 }) };
}

// ── 연합 격려 ──
// 골드는 내구도, 토륨은 공격. 한 사람이 하루에 각각 한 번, 연합 전체로는 max 명까지 더해진다. 매일 0시(KST)에 사라진다.
export const CHEER_RULES = {
  thorium: { cost: 50, stat: 'damage', per: .01, max: 10 },
  gold: { cost: 5000, stat: 'hp', per: .02, max: 10 }
};
export async function cheerState(env, userId, unionId, now = Date.now()) {
  const today = day(now), state = { day: today, hp: 0, damage: 0, count: { gold: 0, thorium: 0 }, mine: { gold: false, thorium: false }, rules: CHEER_RULES };
  if (!unionId) return state;
  const rows = await soft(async () => (await env.DB.prepare('SELECT kind, COUNT(*) AS n FROM union_cheer WHERE union_id = ?1 AND day = ?2 GROUP BY kind').bind(unionId, today).all()).results || [], []);
  for (const row of rows) {
    const rule = CHEER_RULES[row.kind], n = Math.min(rule.max, row.n);
    state.count[row.kind] = n;
    state[rule.stat] = Math.round(n * rule.per * 100) / 100;
  }
  if (userId) for (const row of await soft(async () => (await env.DB.prepare('SELECT kind FROM union_cheer WHERE user_id = ?1 AND day = ?2').bind(userId, today).all()).results || [], [])) state.mine[row.kind] = true;
  return state;
}
export async function giveCheer(env, userId, unionId, kind, now = Date.now()) {
  const rule = Object.hasOwn(CHEER_RULES, kind || '') ? CHEER_RULES[kind] : null;
  if (!rule) return { error: 'bad-kind', message: '격려 종류가 올바르지 않습니다.' };
  const today = day(now);
  if (await env.DB.prepare('SELECT 1 AS ok FROM union_cheer WHERE user_id = ?1 AND day = ?2 AND kind = ?3').bind(userId, today, kind).first()) return { error: 'already', message: '오늘은 이미 격려했습니다. 내일 다시 할 수 있습니다.' };
  const saved = await env.DB.prepare('INSERT INTO union_cheer (user_id, day, kind, union_id, created_at) SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT COUNT(*) FROM union_cheer WHERE union_id = ?4 AND day = ?2 AND kind = ?3) < ?6 ON CONFLICT DO NOTHING').bind(userId, today, kind, unionId, now, rule.max).run();
  if (!saved?.meta?.changes) return { error: 'full', message: '오늘의 격려 효과가 최대입니다.' };
  if (Math.random() < .05) await env.DB.prepare('DELETE FROM union_cheer WHERE day < ?1').bind(today - 7).run();
  return { ok: true };
}
