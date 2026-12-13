require('dotenv').config();
const express = require('express');
const cors = require('cors');
const pool = require('./db');
const { refreshAllPriorities } = require('./priority');

const app = express();
app.use(cors());
// رفع صورة البلاغ بيجي JSON فيه الصورة base64 — محتاج حد أكبر من الافتراضي، لمسار الصورة بس
app.use(/^\/api\/reports\/[0-9a-f-]{36}\/image$/i, express.json({ limit: '7mb' }));
app.use(express.json());

app.use('/api/auth', require('./routes/auth'));
app.use('/api/agencies', require('./routes/agencies'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/sos', require('./routes/sos'));
app.use('/api/staff', require('./routes/staff'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/account', require('./routes/account'));
app.use('/api/support', require('./routes/support'));
app.use('/api/feedback', require('./routes/feedback'));
app.use('/api/admin', require('./routes/admin'));

app.listen(process.env.PORT, () => {
  console.log(`السيرفر شغال على بورت ${process.env.PORT}`);
});

// تحديث الأولوية كل 10 دقايق عشان وقت الانتظار يتحسب
setInterval(() => refreshAllPriorities(pool).catch(console.error), 10 * 60 * 1000);