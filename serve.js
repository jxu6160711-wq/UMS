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

app.get('/api/data', (req, res) => res.json({ ok: true, msg: 'API 正常' }));

const rhDataRoutes = require('./routes/rhData');
app.use('/api/data', rhDataRoutes);

app.use(express.static(__dirname));

app.listen(PORT, () => {
  console.log('RH 企业客户管理: http://localhost:' + PORT);
});
