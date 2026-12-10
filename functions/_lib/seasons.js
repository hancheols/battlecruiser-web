// 시즌: 매월 첫 번째 수요일 0시(KST)에 바뀐다. 첫 시즌은 서버를 켠 뒤 처음 오는 수요일에 시작한다.
// 랭킹·연합 시즌 보상은 구글 연동 계정만 받는다(게스트 계정을 여러 개 만들어 보상을 받는 것을 막는다).
// 예약 작업이 없어서, 시즌이 끝난 뒤 처음 온 요청이 순위를 찍고 아레나 점수를 조정한다. 보상은 각자 다음 접속 때 우편으로 받는다.
import { createGrant } from './grants.js';
import { day, isWednesday, seasonRewards, tierIndex, tierMinScore, TIERS } from './arena-rules.js';

export const ACTIVE_DAYS = 14;        // 연합 순위에 넣는 연합원: 최근 14일 안에 접속
const ARENA_RESET_RATE = .3;          // 시즌이 바뀌면 아레나 점수를 30% 로
const ARENA_REWARD_MIN_TIER = 14;     // 다이아몬드 5 이상만 시즌 보상

// 순위 보상. 게임 화면도 이 표를 받아 그린다.
export const RANK_REWARDS = {
  total: [
    { max: 1, label: '1위', gold: 300000, thorium: 3000 },
    { max: 2, label: '2위', gold: 200000, thorium: 2000 },
    { max: 3, label: '3위', gold: 100000, thorium: 1000 },
    { max: 10, label: '4–10위', gold: 70000, thorium: 700 },
    { max: 100, label: '11–100위', gold: 40000, thorium: 400 },
    { max: 500, label: '101–500위', gold: 20000, thorium: 200 }
  ],
  ship: [
    { max: 1, label: '1위', gold: 100000, thorium: 1000 },
    { max: 2, label: '2위', gold: 70000, thorium: 700 },
    { max: 3, label: '3위', gold: 50000, thorium: 500 },
    { max: 10, label: '4–10위', gold: 20000, thorium: 200 }
  ],
  alliance: [
    { max: 1, label: '1위 연합', gold: 0, thorium: 1000 },
    { max: 2, label: '2위 연합', gold: 0, thorium: 500 },
    { max: 3, label: '3위 연합', gold: 0, thorium: 300 }
  ]
};
const lastRank = table => table.at(-1).max;
const SHIP_LABELS = { dreadnought: '중전함', battlecruiser: '배틀크루저', destroyer: '구축함' };
export const rewardTable = category => category === 'alliance' ? RANK_REWARDS.alliance : category === 'total' ? RANK_REWARDS.total : Object.hasOwn(SHIP_LABELS, category) ? RANK_REWARDS.ship : [];

function firstWednesday(today) {
  let value = today;
  while (!isWednesday(value)) value += 1;
  return value;
}

// 어떤 달(UTC 기준 연·월, 날짜 번호는 KST)의 첫 번째 수요일.
const monthReset = (year, month) => firstWednesday(Math.floor(Date.UTC(year, month, 1) / 86400000));
// start 다음에 처음 오는 '매월 첫 수요일'(다음 달 것).
export function seasonEnd(start) {
  const date = new Date(start * 86400000);
  return monthReset(date.getUTCFullYear(), date.getUTCMonth() + 1);
}
// start 바로 앞의 '매월 첫 수요일'.
export function previousReset(start) {
  const date = new Date(start * 86400000);
  const own = monthReset(date.getUTCFullYear(), date.getUTCMonth());
  return own < start ? own : monthReset(date.getUTCFullYear(), date.getUTCMonth() - 1);
}

export async function currentSeason(env, now = Date.now()) {
  const row = await env.DB.prepare('SELECT number, start_day, end_day FROM season_state WHERE id = 1').bind().first();
  if (row) {
    // 28일 단위로 만들어진 시즌은 끝나는 날을 다음 달 첫 수요일로 옮긴다.
    const end = seasonEnd(row.start_day);
    if (row.end_day !== row.start_day + 28 || row.end_day === end) return row;
    await env.DB.prepare('UPDATE season_state SET end_day = ?1 WHERE id = 1 AND number = ?2').bind(end, row.number).run();
    return { ...row, end_day: end };
  }
  const start = firstWednesday(day(now));
  await env.DB.prepare('INSERT INTO season_state (id, number, start_day, end_day) VALUES (1, 1, ?1, ?2) ON CONFLICT(id) DO NOTHING').bind(start, seasonEnd(start)).run();
  return env.DB.prepare('SELECT number, start_day, end_day FROM season_state WHERE id = 1').bind().first();
}

export function seasonView(season, now = Date.now()) {
  const today = day(now), started = today >= season.start_day;
  return { number: season.number, started, daysLeft: Math.max(0, (started ? season.end_day : season.start_day) - today) };
}

// 어떤 주(그 주가 끝나는 수요일 날짜)가 속한 시즌 번호. 시즌이 끝나는 수요일은 끝나는 시즌에 속한다. 첫 시즌 전이면 0.
export function seasonOfWeek(season, weekEndDay) {
  let number = season.number, start = season.start_day;
  while (number > 0 && weekEndDay <= start) { number -= 1; start = previousReset(start); }
  return number;
}

// 시즌이 끝났으면 한 번에(트랜잭션으로) 처리한다: 보상 자격 기록 → 아레나 점수·전적 조정 → 다음 시즌.
// 문장마다 "아직 이 시즌이 끝나지 않았는지"를 확인하므로, 요청이 겹쳐도 한 번만 반영된다.
export async function rollSeason(env, now = Date.now()) {
  const season = await currentSeason(env, now);
  const today = day(now);
  if (today < season.end_day) return season;
  const open = 'EXISTS (SELECT 1 FROM season_state WHERE id = 1 AND number = ?1)';
  const board = (category, limit) => env.DB.prepare(
    `INSERT OR IGNORE INTO season_rewards (season, user_id, category, rank)
     SELECT ?1, user_id, ?2, rn FROM (SELECT user_id, ROW_NUMBER() OVER (ORDER BY rank_key DESC, reached_at ASC) AS rn FROM rank_entries WHERE category = ?2 ORDER BY rn LIMIT ?3)
     WHERE ${open}`
  ).bind(season.number, category, limit);
  const activeSince = now - ACTIVE_DAYS * 86400000;
  await env.DB.batch([
    board('total', lastRank(RANK_REWARDS.total)),
    ...Object.keys(SHIP_LABELS).map(category => board(category, lastRank(RANK_REWARDS.ship))),
    env.DB.prepare(
      `INSERT OR IGNORE INTO season_rewards (season, user_id, category, rank)
       SELECT ?1, m.user_id, 'alliance', top.rn FROM (
         SELECT a.union_id, ROW_NUMBER() OVER (ORDER BY SUM(r.grade) DESC, u.created_at ASC) AS rn FROM union_members a
         JOIN players p ON p.user_id = a.user_id JOIN rank_entries r ON r.user_id = a.user_id AND r.category = 'total' JOIN unions u ON u.id = a.union_id
         WHERE p.last_seen >= ?2 GROUP BY a.union_id ORDER BY rn LIMIT ?3
       ) top JOIN union_members m ON m.union_id = top.union_id
       WHERE EXISTS (SELECT 1 FROM identities i WHERE i.user_id = m.user_id) AND ${open}`
    ).bind(season.number, activeSince, lastRank(RANK_REWARDS.alliance)),
    env.DB.prepare(`INSERT OR IGNORE INTO season_rewards (season, user_id, category, rank, value) SELECT ?1, user_id, 'arena', 0, score FROM arena_players WHERE defense_power > 0 AND score >= ?2 AND ${open}`).bind(season.number, tierMinScore(ARENA_REWARD_MIN_TIER)),
    env.DB.prepare(`UPDATE arena_players SET score = CAST(score * ?2 AS INTEGER), wins = 0, losses = 0, draws = 0 WHERE ${open}`).bind(season.number, ARENA_RESET_RATE),
    env.DB.prepare('UPDATE season_state SET number = number + 1, start_day = end_day, end_day = ?2 WHERE id = 1 AND number = ?1').bind(season.number, seasonEnd(season.end_day))
  ]);
  return currentSeason(env, now);
}

function mailFor(row, arena) {
  const n = row.season;
  const thanks = '시즌 내내 함대를 이끌어 주신 지휘관님의 노고에 감사드립니다. 보상을 전달합니다.';
  if (row.category === 'arena') {
    const index = tierIndex(row.value);
    const reward = seasonRewards(index, { seasonWeekMissed: JSON.parse(arena?.missed_seasons || '[]').includes(n) });
    if (!reward) return null;
    const items = Object.fromEntries(Object.entries(reward).filter(([, amount]) => amount > 0));
    return { orderId: `arena-season-${row.user_id}-${n}`, title: `아레나 시즌 ${n} 보상 · ${TIERS[index].label}`, body: `축하합니다! 시즌 ${n}을 ${TIERS[index].label} 등급으로 마치셨습니다. 한 주도 빠짐없이 전선을 지켜 주신 지휘관님의 노고에 진심으로 감사드립니다.`, items };
  }
  const tier = rewardTable(row.category).find(item => row.rank <= item.max);
  if (!tier) return null;
  if (row.category === 'alliance') return { orderId: `season-${row.user_id}-${n}-alliance`, title: `시즌 ${n} 연합 ${row.rank}위 보상`, body: `축하합니다! 소속 연합이 시즌 ${n} 연합 순위 ${row.rank}위에 올랐습니다. 함께 싸워 주신 모든 연합원의 노고에 감사드립니다.`, items: { thorium: tier.thorium } };
  const place = row.category === 'total' ? `종합 ${row.rank}위` : `${SHIP_LABELS[row.category]} ${row.rank}위`;
  return { orderId: `season-${row.user_id}-${n}-${row.category}`, title: `시즌 ${n} 랭킹 보상 · ${place}`, body: `축하합니다! 시즌 ${n} 랭킹 ${place}에 오르셨습니다. ${thanks}`, items: { gold: tier.gold, thorium: tier.thorium } };
}

// 받을 시즌 보상을 지급함으로 보낸다. 우편 번호로 중복을 막으므로 다시 불러도 안전하다.
// 아레나 보상은 주간 정산이 끝나야 자격을 알 수 있어, 정산 뒤(/api/arena)에서만 보낸다(includeArena).
export async function deliverSeasonRewards(env, userId, { includeArena = false } = {}, now = Date.now()) {
  const rows = (await env.DB.prepare('SELECT season, user_id, category, rank, value FROM season_rewards WHERE user_id = ?1 AND delivered_at IS NULL').bind(userId).all()).results || [];
  const pending = rows.filter(row => includeArena || row.category !== 'arena');
  if (!pending.length) return 0;
  const arena = includeArena ? await env.DB.prepare('SELECT missed_seasons FROM arena_players WHERE user_id = ?1').bind(userId).first() : null;
  let sent = 0;
  for (const row of pending) {
    const mail = mailFor(row, arena);
    if (mail) { await createGrant(env, { userId, ...mail }); sent += 1; }
    await env.DB.prepare('UPDATE season_rewards SET delivered_at = ?1 WHERE season = ?2 AND user_id = ?3 AND category = ?4').bind(now, row.season, userId, row.category).run();
  }
  return sent;
}
