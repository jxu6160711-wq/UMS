# RH 企业客户管理系统 — 部署文档

## 一、环境要求

| 项目 | 要求 |
|------|------|
| 操作系统 | Linux (CentOS 7+ / Ubuntu 18+) 或 Windows Server |
| Node.js | >= 16.x |
| npm | >= 8.x |
| 网络 | 服务器能访问 MySQL 数据库 `10.132.11.32:3306` |
| 端口 | 默认 `3080`，需在防火墙/安全组中放行 |

---

## 二、部署步骤

### 1. 获取代码

```bash
git clone https://github.com/jxu6160711-wq/UMS.git
cd UMS
```

### 2. 安装依赖

```bash
npm install
```

### 3. 配置环境变量

在项目根目录创建 `.env` 文件（参考 `.env.example`）：

```bash
cp .env.example .env
```

编辑 `.env` 填入实际配置：

```ini
# 数据库配置
DB_HOST=10.132.11.32
DB_PORT=3306
DB_USER=ywreader
DB_PASSWORD=hmyw@2016
DB_NAME=rh_prod

# 登录账号
LOGIN_USER=RunningHub
LOGIN_PASS=Haima123

# 服务端口
PORT=3080
```

### 4. 创建数据目录

调研数据会保存到 `data/` 目录：

```bash
mkdir -p data
```

### 5. 启动服务

**直接启动：**
```bash
node serve.js
```

**使用 PM2（推荐，进程守护 + 自动重启）：**
```bash
# 安装 PM2
npm install -g pm2

# 启动服务
pm2 start serve.js --name rh-ums

# 设置开机自启
pm2 save
pm2 startup

# 其他常用命令
pm2 status          # 查看状态
pm2 logs rh-ums     # 查看日志
pm2 restart rh-ums  # 重启
pm2 stop rh-ums     # 停止
```

### 6. 验证部署

浏览器访问：

- 管理后台：`http://服务器IP:3080`
- 调研表页面：`http://服务器IP:3080/survey.html`
- API 健康检查：`http://服务器IP:3080/api/data`（应返回 `{"ok":true,"msg":"API 正常"}`）

---

## 三、前后端分离部署（可选）

如需通过 GitHub Pages 访问前端，前端静态文件已托管在：

`https://jxu6160711-wq.github.io/UMS/`

需修改两处 `API_HOST` 指向后端公网地址：

**app.js 第 2 行：**
```javascript
const API_HOST = 'http://你的服务器公网IP:3080';
```

**survey.html 第 192 行：**
```javascript
var API_HOST = 'http://你的服务器公网IP:3080';
```

修改后重新提交推送：
```bash
git add app.js survey.html
git commit -m "config: set API_HOST to production server"
git push origin master
```

> 注意：后端需启用 CORS（已默认启用），且后端服务器必须能被外网访问。

---

## 四、Nginx 反向代理（可选）

如需使用域名或 HTTPS，可配置 Nginx 反向代理：

```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://127.0.0.1:3080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 300s;
    }
}
```

```bash
# 测试配置 & 重载
nginx -t
nginx -s reload
```

---

## 五、防火墙配置

**Linux (firewalld)：**
```bash
firewall-cmd --permanent --add-port=3080/tcp
firewall-cmd --reload
```

**Linux (ufw)：**
```bash
ufw allow 3080/tcp
```

**云服务器：** 在安全组规则中添加入方向 TCP 3080 端口。

---

## 六、项目文件说明

```
UMS/
├── serve.js              # 后端入口（Express 服务）
├── config/db.js          # 数据库连接池配置
├── routes/rhData.js      # 数据查询路由
├── services/rhData.js    # 数据库查询逻辑
├── index.html            # 管理后台页面
├── styles.css            # 样式
├── app.js                # 前端逻辑
├── survey.html           # 调研表页面（手机友好）
├── import-data.json      # Excel 导入的客户数据
├── package.json          # 依赖管理
├── .env.example          # 环境变量模板
├── .env                  # 环境变量（不提交到 Git）
└── data/                 # 调研数据存储目录（不提交到 Git）
    └── surveys.json      # 调研提交记录
```

---

## 七、常见问题

| 问题 | 解决方案 |
|------|----------|
| 数据库连接失败 | 检查服务器到 `10.132.11.32:3306` 的网络连通性：`telnet 10.132.11.32 3306` |
| 页面打不开 | 检查端口是否放行，服务是否启动：`pm2 status` |
| 查询超时 | 大数据量企业首次查询较慢属正常，已有缓存机制，后续会加快 |
| 调研表提交失败 | 检查 `data/` 目录是否存在且有写入权限：`chmod 755 data/` |
| GitHub Pages 访问 API 失败 | 确认 `app.js` 和 `survey.html` 中的 `API_HOST` 已改为后端公网地址 |
