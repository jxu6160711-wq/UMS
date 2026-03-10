const { query, queryWithTimeout } = require('../config/db');

const MAX_IDS = 500;
const CACHE_TTL = 3 * 60 * 1000;
const cache = new Map();

function parseUserIds(ids) {
  if (Array.isArray(ids)) return ids.slice(0, MAX_IDS);
  if (typeof ids === 'string') {
    return ids.split(/[\s,，、]+/).map((s) => s.trim()).filter(Boolean).slice(0, MAX_IDS);
  }
  return [];
}

function placeholders(arr) { return arr.map(() => '?').join(','); }

function fmtDate(d) {
  if (!d) return '';
  if (typeof d === 'string') return d.slice(0, 10);
  const dt = d instanceof Date ? d : new Date(d);
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
}

function cacheKey(prefix, ids) { return prefix + ':' + ids.sort().join(','); }
function getCache(key) {
  const item = cache.get(key);
  if (!item) return null;
  if (Date.now() - item.ts > CACHE_TTL) { cache.delete(key); return null; }
  return item.data;
}
function setCache(key, data) {
  cache.set(key, { data, ts: Date.now() });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
}

// ============ t_order 查询（数据量小，直接用 pool.query） ============

/** 充值明细：逐用户，全部历史 */
async function getRechargeDaily(userIds) {
  const ids = parseUserIds(userIds);
  if (!ids.length) return [];
  const key = cacheKey('recharge', ids);
  const hit = getCache(key);
  if (hit) return hit;

  const sql =
    'SELECT user_id, DATE(create_time) AS date, ' +
    'ROUND(SUM(order_money) / 100, 2) AS totalAmount, ' +
    "IFNULL(NULLIF(TRIM(currency), ''), 'CNY') AS currency " +
    'FROM rh_prod.t_order WHERE user_id = ? ' +
    'AND order_status IN ("SUBSCRIBED","SUB_CANCELLED","SUB_RENEW","SUCCESS") ' +
    "GROUP BY DATE(create_time), IFNULL(NULLIF(TRIM(currency), ''), 'CNY') " +
    'ORDER BY date DESC';

  const rows = (await Promise.all(
    ids.map((uid) => query(sql, [uid]).then(([r]) => r).catch(() => []))
  )).flat().sort((a, b) => (a.date > b.date ? -1 : 1));

  setCache(key, rows);
  return rows;
}

// ============ 消耗明细：直接走 user_id 索引 + 时间范围 ============

async function getConsumption(userIds) {
  const ids = parseUserIds(userIds);
  if (!ids.length) return [];
  const key = cacheKey('consume', ids);
  const hit = getCache(key);
  if (hit) return hit;

  async function queryOneUser(uid) {
    try {
      const [result] = await queryWithTimeout(
        'SELECT a.consume_date, a.wallet_consume, b.remaining_amount ' +
        'FROM (' +
        '  SELECT DATE(consume_time) AS consume_date,' +
        '         ROUND(SUM(amount), 3) AS wallet_consume,' +
        '         MAX(id) AS max_day_id' +
        '  FROM rh_prod.t_corp_api_consume_detail' +
        "  WHERE user_id = ? AND status = '1' AND consume_time IS NOT NULL" +
        '  AND consume_time >= DATE_SUB(CURDATE(), INTERVAL 3 MONTH)' +
        '  GROUP BY DATE(consume_time)' +
        ') a' +
        ' LEFT JOIN rh_prod.t_corp_api_consume_detail b ON b.id = a.max_day_id' +
        ' ORDER BY a.consume_date DESC',
        [uid]
      );

      return result.map((r) => ({
        user_id: uid,
        consume_date: fmtDate(r.consume_date),
        wallet_consume: Math.abs(Number(r.wallet_consume) || 0),
        remaining_amount: Number(r.remaining_amount) || 0,
      }));
    } catch (err) {
      console.warn('consume failed for', uid, err.message);
      return [];
    }
  }

  const rows = (await Promise.all(ids.map(queryOneUser)))
    .flat()
    .sort((a, b) => (a.consume_date > b.consume_date ? -1 : 1));

  setCache(key, rows);
  return rows;
}

// ============ 运行数据：逐用户查 ============

async function getRunning(userIds) {
  const ids = parseUserIds(userIds);
  if (!ids.length) return [];
  const key = cacheKey('running', ids);
  const hit = getCache(key);
  if (hit) return hit;

  const sql =
    'SELECT user_id, task_type, workflow_id, webapp_id, workflow_name, ' +
    "CASE WHEN task_type = 'SKU_EXTERNAL_API' THEN task_name ELSE '' END AS task_name_display, " +
    'COUNT(id) AS total_run_count, ' +
    "COUNT(CASE WHEN task_status = 'SUCCESS' THEN 1 END) AS success_count, " +
    "COUNT(CASE WHEN task_status = 'FAILED' THEN 1 END) AS failed_count " +
    'FROM rh_prod.t_user_task ' +
    'WHERE del_flag = 0 AND create_time >= DATE_SUB(CURDATE(), INTERVAL 1 MONTH) AND user_id = ? ' +
    'GROUP BY user_id, task_type, workflow_id, webapp_id, workflow_name, task_name ' +
    'ORDER BY total_run_count DESC';

  const rows = (await Promise.all(
    ids.map((uid) => query(sql, [uid]).then(([r]) => r).catch(() => []))
  )).flat();

  setCache(key, rows);
  return rows;
}

// ============ 汇总：充值(t_order) + 余额(MAX(id)+点查) ============

async function getRechargeSummary(userIds) {
  const ids = parseUserIds(userIds);
  if (!ids.length) return { total: 0, byType: [], totalConsume: 0, walletBalance: 0 };

  const key = cacheKey('summary', ids);
  const hit = getCache(key);
  if (hit) return hit;

  // 每用户：充值按类型 + 余额，两步并行
  const perUser = ids.map(async (uid) => {
    const [rechargeRes, balRes] = await Promise.all([
      query(
        'SELECT product_type, ROUND(SUM(order_money) / 100, 2) AS amount ' +
        'FROM rh_prod.t_order WHERE user_id = ? ' +
        'AND order_status IN ("SUBSCRIBED","SUB_CANCELLED","SUB_RENEW","SUCCESS") ' +
        'GROUP BY product_type', [uid]
      ).then(([r]) => r).catch(() => []),

      query('SELECT MAX(id) AS mid FROM rh_prod.t_corp_api_consume_detail WHERE user_id = ?', [uid])
        .then(async ([[maxRow]]) => {
          if (!maxRow || !maxRow.mid) return 0;
          const [[row]] = await query(
            'SELECT remaining_amount AS bal FROM rh_prod.t_corp_api_consume_detail WHERE id = ?', [maxRow.mid]
          );
          return Number((row && row.bal) || 0);
        }).catch(() => 0),
    ]);
    return { recharge: rechargeRes, bal: balRes };
  });

  const userResults = await Promise.all(perUser);

  const typeMap = {};
  let walletTotal = 0, walletBalance = 0;
  for (const u of userResults) {
    walletBalance += u.bal;
    for (const r of u.recharge) {
      const pt = r.product_type;
      const name = pt == 1 ? 'RH币' : pt == 2 ? '会员' : pt == 3 ? '钱包' : '其他(' + pt + ')';
      typeMap[name] = (typeMap[name] || 0) + Number(r.amount || 0);
      if (pt == 3) walletTotal += Number(r.amount || 0);
    }
  }

  const rechargeRows = Object.entries(typeMap).map(([typeName, amount]) => ({
    typeName, amount: Math.round(amount * 100) / 100
  }));
  let total = 0;
  rechargeRows.forEach((r) => { total += r.amount; });
  walletBalance = Math.round(walletBalance * 1000) / 1000;

  const result = {
    total: Math.round(total * 100) / 100,
    byType: rechargeRows,
    totalConsume: Math.abs(Math.round((walletTotal - walletBalance) * 1000) / 1000),
    walletBalance,
  };
  setCache(key, result);
  return result;
}

// ============ 月度趋势：一条 SQL 同时拿充值总额和钱包充值 ============

async function getMonthlyTrend(userIds) {
  const ids = parseUserIds(userIds);
  if (!ids.length) return [];

  const key = cacheKey('trend', ids);
  const hit = getCache(key);
  if (hit) return hit;

  // 一条 SQL 同时取月度总充值和钱包充值
  const trendSql =
    "SELECT DATE_FORMAT(create_time, '%Y-%m') AS month, " +
    'ROUND(SUM(order_money) / 100, 2) AS recharge, ' +
    'ROUND(SUM(CASE WHEN product_type = 3 THEN order_money ELSE 0 END) / 100, 2) AS walletAmt ' +
    'FROM rh_prod.t_order WHERE user_id = ? ' +
    'AND order_status IN ("SUBSCRIBED","SUB_CANCELLED","SUB_RENEW","SUCCESS") ' +
    "AND create_time >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH) " +
    "GROUP BY DATE_FORMAT(create_time, '%Y-%m')";

  const allRows = (await Promise.all(
    ids.map((uid) => query(trendSql, [uid]).then(([r]) => r).catch(() => []))
  )).flat();

  // 合并所有用户的月度数据
  const rMap = {}, wMap = {};
  for (const r of allRows) {
    rMap[r.month] = (rMap[r.month] || 0) + Number(r.recharge || 0);
    wMap[r.month] = (wMap[r.month] || 0) + Number(r.walletAmt || 0);
  }

  // 从消耗明细缓存取月度消耗
  const consumeCache = getCache(cacheKey('consume', ids));
  const cMap = {};
  if (consumeCache && consumeCache.length) {
    for (const r of consumeCache) {
      const m = r.consume_date ? r.consume_date.slice(0, 7) : '';
      if (m) cMap[m] = (cMap[m] || 0) + Math.abs(Number(r.wallet_consume) || 0);
    }
  }

  const months = [...new Set([...Object.keys(rMap), ...Object.keys(wMap), ...Object.keys(cMap)])].sort();

  const result = months.map((m) => ({
    month: m,
    recharge: rMap[m] || 0,
    consume: cMap[m] || wMap[m] || 0,
  }));

  setCache(key, result);
  return result;
}

// ============ 数据看板 ============

async function getDashboardData(enterprises) {
  if (!enterprises || !enterprises.length) {
    return { summary: {}, trend: [], ranking: {}, comparison: {} };
  }

  const allUids = [];
  for (const ent of enterprises) {
    for (const uid of (ent.userIds || [])) {
      if (!allUids.includes(uid)) allUids.push(uid);
    }
  }
  if (!allUids.length) return { summary: {}, trend: [], ranking: {}, comparison: {} };

  const key = 'dashboard:' + allUids.sort().join(',');
  const hit = getCache(key);
  if (hit) return hit;

  const rechargeSql =
    'SELECT DATE(create_time) AS d, product_type, ROUND(SUM(order_money)/100, 2) AS amount ' +
    'FROM rh_prod.t_order WHERE user_id = ? ' +
    'AND order_status IN ("SUBSCRIBED","SUB_CANCELLED","SUB_RENEW","SUCCESS") ' +
    'AND create_time >= DATE_SUB(CURDATE(), INTERVAL 60 DAY) ' +
    'GROUP BY DATE(create_time), product_type';

  const consumeSql =
    'SELECT DATE(consume_time) AS d, ROUND(SUM(amount), 3) AS consume ' +
    'FROM rh_prod.t_corp_api_consume_detail ' +
    "WHERE user_id = ? AND status = '1' AND consume_time IS NOT NULL " +
    'AND consume_time >= DATE_SUB(CURDATE(), INTERVAL 60 DAY) ' +
    'GROUP BY DATE(consume_time)';

  const rechargeByUid = {}, consumeByUid = {};
  const BATCH = 8;
  for (let i = 0; i < allUids.length; i += BATCH) {
    const batch = allUids.slice(i, i + BATCH);
    const results = await Promise.all(batch.map(async (uid) => {
      const [rech, cons] = await Promise.all([
        query(rechargeSql, [uid]).then(([r]) => r).catch(() => []),
        queryWithTimeout(consumeSql, [uid]).then(([r]) => r).catch(() => []),
      ]);
      return { uid, recharge: rech, consume: cons };
    }));
    for (const r of results) {
      rechargeByUid[r.uid] = r.recharge;
      consumeByUid[r.uid] = r.consume;
    }
  }

  const now = new Date();
  const dayStr = (n) => {
    const d = new Date(now); d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const todayStr = dayStr(0);
  const yesterdayStr = dayStr(-1);
  const d7Start = dayStr(-6);
  const d7PrevStart = dayStr(-13);
  const d7PrevEnd = dayStr(-7);
  const d30Start = dayStr(-29);
  const d30PrevStart = dayStr(-59);
  const d30PrevEnd = dayStr(-30);
  const monthStart = todayStr.slice(0, 8) + '01';

  function inR(ds, s, e) { return ds >= s && ds <= e; }

  function buildSummary(start, end) {
    let total = 0, member = 0, rhCoin = 0, wallet = 0, consume = 0;
    for (const uid of allUids) {
      for (const r of (rechargeByUid[uid] || [])) {
        const d = fmtDate(r.d); if (!inR(d, start, end)) continue;
        const amt = Number(r.amount) || 0;
        total += amt;
        if (r.product_type == 2) member += amt;
        else if (r.product_type == 1) rhCoin += amt;
        else if (r.product_type == 3) wallet += amt;
      }
      for (const c of (consumeByUid[uid] || [])) {
        if (!inR(fmtDate(c.d), start, end)) continue;
        consume += Math.abs(Number(c.consume) || 0);
      }
    }
    return {
      totalRecharge: Math.round(total * 100) / 100,
      memberRecharge: Math.round(member * 100) / 100,
      rhCoinRecharge: Math.round(rhCoin * 100) / 100,
      walletRecharge: Math.round(wallet * 100) / 100,
      walletConsume: Math.round(consume * 1000) / 1000,
    };
  }

  const summary = {
    yesterday: buildSummary(yesterdayStr, yesterdayStr),
    last7days: buildSummary(d7Start, todayStr),
    thisMonth: buildSummary(monthStart, todayStr),
  };

  const trendMap = {};
  for (const uid of allUids) {
    for (const r of (rechargeByUid[uid] || [])) {
      const d = fmtDate(r.d); if (!inR(d, d30Start, todayStr)) continue;
      if (!trendMap[d]) trendMap[d] = { date: d, recharge: 0, consume: 0 };
      trendMap[d].recharge += Number(r.amount) || 0;
    }
    for (const c of (consumeByUid[uid] || [])) {
      const d = fmtDate(c.d); if (!inR(d, d30Start, todayStr)) continue;
      if (!trendMap[d]) trendMap[d] = { date: d, recharge: 0, consume: 0 };
      trendMap[d].consume += Math.abs(Number(c.consume) || 0);
    }
  }
  const trend = Object.values(trendMap)
    .map((t) => ({ date: t.date, recharge: Math.round(t.recharge * 100) / 100, consume: Math.round(t.consume * 1000) / 1000 }))
    .sort((a, b) => a.date.localeCompare(b.date));

  function entRecharge(ent, s, e) {
    let t = 0;
    for (const uid of (ent.userIds || [])) {
      for (const r of (rechargeByUid[uid] || [])) { if (inR(fmtDate(r.d), s, e)) t += Number(r.amount) || 0; }
    }
    return Math.round(t * 100) / 100;
  }
  function entConsume(ent, s, e) {
    let t = 0;
    for (const uid of (ent.userIds || [])) {
      for (const c of (consumeByUid[uid] || [])) { if (inR(fmtDate(c.d), s, e)) t += Math.abs(Number(c.consume) || 0); }
    }
    return Math.round(t * 1000) / 1000;
  }

  const ranking = {
    recharge7: enterprises.map((e) => ({ name: e.name, amount: entRecharge(e, d7Start, todayStr) })).sort((a, b) => b.amount - a.amount).slice(0, 50),
    recharge30: enterprises.map((e) => ({ name: e.name, amount: entRecharge(e, d30Start, todayStr) })).sort((a, b) => b.amount - a.amount).slice(0, 50),
    consume7: enterprises.map((e) => ({ name: e.name, amount: entConsume(e, d7Start, todayStr) })).sort((a, b) => b.amount - a.amount).slice(0, 50),
    consume30: enterprises.map((e) => ({ name: e.name, amount: entConsume(e, d30Start, todayStr) })).sort((a, b) => b.amount - a.amount).slice(0, 50),
  };

  const gRate = (cur, prev) => prev === 0 ? (cur > 0 ? 100 : 0) : Math.round((cur - prev) / prev * 10000) / 100;
  function buildCmp(cs, ce, ps, pe) {
    return enterprises.map((ent) => {
      const rc = entRecharge(ent, cs, ce), rp = entRecharge(ent, ps, pe);
      const cc = entConsume(ent, cs, ce), cp = entConsume(ent, ps, pe);
      return {
        name: ent.name,
        rechargeCur: rc, rechargePrev: rp,
        rechargeDiff: Math.round((rc - rp) * 100) / 100,
        rechargeRate: gRate(rc, rp),
        consumeCur: cc, consumePrev: cp,
        consumeDiff: Math.round((cc - cp) * 1000) / 1000,
        consumeRate: gRate(cc, cp),
      };
    });
  }

  const comparison = {
    days7: buildCmp(d7Start, todayStr, d7PrevStart, d7PrevEnd),
    days30: buildCmp(d30Start, todayStr, d30PrevStart, d30PrevEnd),
  };

  const result = { summary, trend, ranking, comparison };
  setCache(key, result);
  return result;
}

module.exports = { getRechargeDaily, getConsumption, getRunning, getRechargeSummary, getMonthlyTrend, getDashboardData };
