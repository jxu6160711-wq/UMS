const mysql = require('mysql2/promise');

const QUERY_TIMEOUT = 60000;

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || '3306', 10),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 30,
  queueLimit: 0,
  connectTimeout: 10000,
  supportBigNumbers: true,
  bigNumberStrings: true,
});

// 简单查询：直接用 pool，不设 session 超时（省一次 roundtrip）
function query(sql, params) {
  return pool.query(sql, params);
}

// 可能慢的查询：用独立连接设超时
async function queryWithTimeout(sql, params, timeout = QUERY_TIMEOUT) {
  const conn = await pool.getConnection();
  try {
    await conn.query(`SET SESSION MAX_EXECUTION_TIME = ${timeout}`);
    const result = await conn.query(sql, params);
    return result;
  } finally {
    conn.release();
  }
}

module.exports = { pool, query, queryWithTimeout };
