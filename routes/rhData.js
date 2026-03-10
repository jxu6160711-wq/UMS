const express = require('express');
const { getRechargeDaily, getConsumption, getRunning, getRechargeSummary, getMonthlyTrend, getDashboardData } = require('../services/rhData');

const router = express.Router();

function getIds(req) {
  if (req.body && Array.isArray(req.body.userIds)) return req.body.userIds;
  if (req.body && req.body.userIds) return [].concat(req.body.userIds);
  const q = req.query.ids;
  if (q) return q.split(/[\s,，、]+/).map((s) => s.trim()).filter(Boolean);
  return [];
}

router.get('/recharge', async (req, res) => {
  try {
    const ids = getIds(req);
    const data = await getRechargeDaily(ids);
    res.json(data);
  } catch (err) {
    console.error('recharge error', err);
    res.status(500).json({ error: err.message || '查询失败' });
  }
});

router.post('/recharge', async (req, res) => {
  try {
    const ids = getIds(req);
    const data = await getRechargeDaily(ids);
    res.json(data);
  } catch (err) {
    console.error('recharge error', err);
    res.status(500).json({ error: err.message || '查询失败' });
  }
});

router.get('/consumption', async (req, res) => {
  try {
    const ids = getIds(req);
    const data = await getConsumption(ids);
    res.json(data);
  } catch (err) {
    console.error('consumption error', err);
    res.status(500).json({ error: err.message || '查询失败' });
  }
});

router.post('/consumption', async (req, res) => {
  try {
    const ids = getIds(req);
    const data = await getConsumption(ids);
    res.json(data);
  } catch (err) {
    console.error('consumption error', err);
    res.status(500).json({ error: err.message || '查询失败' });
  }
});

router.get('/running', async (req, res) => {
  try {
    const ids = getIds(req);
    const data = await getRunning(ids);
    res.json(data);
  } catch (err) {
    console.error('running error', err);
    res.status(500).json({ error: err.message || '查询失败' });
  }
});

router.post('/running', async (req, res) => {
  try {
    const ids = getIds(req);
    const data = await getRunning(ids);
    res.json(data);
  } catch (err) {
    console.error('running error', err);
    res.status(500).json({ error: err.message || '查询失败' });
  }
});

router.get('/summary', async (req, res) => {
  try {
    const ids = getIds(req);
    const data = await getRechargeSummary(ids);
    res.json(data);
  } catch (err) {
    console.error('summary error', err);
    res.status(500).json({ error: err.message || '查询失败' });
  }
});

router.get('/trend', async (req, res) => {
  try {
    const ids = getIds(req);
    const data = await getMonthlyTrend(ids);
    res.json(data);
  } catch (err) {
    console.error('trend error', err);
    res.status(500).json({ error: err.message || '查询失败' });
  }
});

router.post('/dashboard', async (req, res) => {
  try {
    const data = await getDashboardData(req.body.enterprises || []);
    res.json(data);
  } catch (err) {
    console.error('dashboard error', err);
    res.status(500).json({ error: err.message || '查询失败' });
  }
});

module.exports = router;
