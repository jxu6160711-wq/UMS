require('dotenv').config();
const express = require('express');
const cors = require('cors');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '5mb' }));

app.post('/api/auth/login', (req, res) => {
  const { user, pass } = req.body || {};
  if (user === process.env.LOGIN_USER && pass === process.env.LOGIN_PASS) {
    res.json({ ok: true, user });
  } else {
    res.status(401).json({ ok: false, error: '账号或密码错误' });
  }
});

const fs = require('fs');
const path = require('path');
const SURVEY_DIR = path.join(__dirname, 'data');
const SURVEY_FILE = path.join(SURVEY_DIR, 'surveys.json');

function readSurveys() {
  try { return JSON.parse(fs.readFileSync(SURVEY_FILE, 'utf8')); } catch { return []; }
}
function writeSurveys(list) {
  if (!fs.existsSync(SURVEY_DIR)) fs.mkdirSync(SURVEY_DIR, { recursive: true });
  fs.writeFileSync(SURVEY_FILE, JSON.stringify(list, null, 2), 'utf8');
}

app.post('/api/survey', (req, res) => {
  const d = req.body || {};
  if (!d.name || !d.name.trim()) return res.status(400).json({ error: '公司名称必填' });
  const entry = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2),
    name: d.name.trim(),
    userIds: Array.isArray(d.userIds) ? d.userIds : [],
    businessScenario: d.businessScenario || '',
    serviceRegion: d.serviceRegion || '',
    businessLaunchTime: d.businessLaunchTime || '',
    aiServicesUsed: Array.isArray(d.aiServicesUsed) ? d.aiServicesUsed : [],
    productAiServices: d.productAiServices || '',
    estimatedMonthlyConsumption: d.estimatedMonthlyConsumption || '',
    peakHours: d.peakHours || '',
    suggestionsForRh: d.suggestionsForRh || '',
    submittedAt: new Date().toISOString(),
  };
  const list = readSurveys();
  list.push(entry);
  writeSurveys(list);
  res.json({ ok: true, id: entry.id });
});

app.get('/api/survey/list', (req, res) => {
  res.json(readSurveys());
});

app.get('/api/data', (req, res) => res.json({ ok: true, msg: 'API 正常' }));

const rhDataRoutes = require('./routes/rhData');
app.use('/api/data', rhDataRoutes);

app.use(express.static(__dirname));

app.listen(PORT, () => {
  console.log('RH 企业客户管理: http://localhost:' + PORT);
});
