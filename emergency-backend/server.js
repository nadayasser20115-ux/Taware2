require('dotenv').config();
const express = require('express');
const cors = require('cors');
const pool = require('./db');
const { refreshAllPriorities } = require('./priority');

const app = express();
app.disable('x-powered-by');

// وراء proxy/استضافة؟ اضبطي TRUST_PROXY (مثلاً 1) عشان الـ IP بتاع العميل يتحسب صح في الـ rate limit
if (process.env.TRUST_PROXY) {
  const v = process.env.TRUST_PROXY;
  app.set('trust proxy', /^\d+$/.test(v) ? Number(v) : v === 'true' ? true : v);
}

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET مش موجود في .env — السيرفر مش هيشتغل من غيره');
  process.exit(1);
} else if (process.env.JWT_SECRET.length < 32) {
  console.warn('تحذير: JWT_SECRET قصير، استخدمي سر عشوائي طوله 32 حرف على الأقل');
}

// هيدرز أمان أساسية (بديل خفيف عن helmet من غير مكتبة جديدة)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  next();
});

// CORS: ALLOWED_ORIGINS في .env (روابط مفصولة بفاصلة، مثلاً رابط Vercel). لو فاضية بيفضل مفتوح زي الأول.
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
if (allowedOrigins.length) {
  const devOk = process.env.NODE_ENV !== 'production';
  app.use(cors({
    origin: (origin, cb) => {
      const ok = !origin || allowedOrigins.includes(origin) || (devOk && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
      cb(null, ok);
    },
  }));
} else {
  console.warn('تحذير: ALLOWED_ORIGINS مش مضبوط — CORS مفتوح لأي موقع');
  app.use(cors());
}
// رفع صورة البلاغ بيجي JSON فيه الصورة base64 — محتاج حد أكبر من الافتراضي، لمسار الصورة بس
app.use(/^\/api\/reports\/[0-9a-f-]{36}\/image$/i, express.json({ limit: '7mb' }));
app.use(/^\/api\/staff\/reports\/[0-9a-f-]{36}\/resolution-photo$/i, express.json({ limit: '7mb' }));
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

// معالج أخطاء عام: رد JSON بدون تفاصيل داخلية
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'حجم الطلب كبير جدًا' });
  if (err && err.status && err.status < 500) return res.status(err.status).json({ error: 'طلب غير صالح' });
  console.error(err);
  res.status(500).json({ error: 'خطأ في السيرفر' });
});

app.listen(process.env.PORT, () => {
  console.log(`السيرفر شغال على بورت ${process.env.PORT}`);
});

// تحديث الأولوية كل 10 دقايق عشان وقت الانتظار يتحسب
setInterval(() => refreshAllPriorities(pool).catch(console.error), 10 * 60 * 1000);