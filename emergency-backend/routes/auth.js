const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { clientIp, makeCounter, ipLimiter } = require('../middleware/rateLimit');

const router = express.Router();

// حدود ضد تخمين كلمات المرور والتسجيل الجماعي (في الذاكرة)
const authLimit = ipLimiter(30, 15 * 60 * 1000, 'محاولات كتيرة، حاول بعد شوية');
const loginFails = makeCounter(8, 15 * 60 * 1000); // محاولات فاشلة لنفس الحساب+الجهاز

// توحيد رقم الموبايل لصيغة +20XXXXXXXXXX
function normalizePhone(input) {
  let p = String(input || '').replace(/[\s\-()]/g, '');
  if (p.startsWith('+20')) {
    // تمام
  } else if (p.startsWith('0020')) {
    p = '+20' + p.slice(4);
  } else if (p.startsWith('20')) {
    p = '+' + p;
  } else if (p.startsWith('0')) {
    p = '+20' + p.slice(1);
  } else {
    return null;
  }
  return /^\+20[0-9]{10}$/.test(p) ? p : null;
}

function makeToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, agency_id: user.agency_id },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// تسجيل حساب مواطن جديد
router.post('/register', authLimit, async (req, res) => {
  try {
    const { full_name, phone, email, password, governorate_id } = req.body;

    if (!full_name || !phone || !password) {
      return res.status(400).json({ error: 'الاسم ورقم الموبايل وكلمة المرور مطلوبين' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'كلمة المرور لازم تكون 8 حروف على الأقل' });
    }

    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      return res.status(400).json({ error: 'رقم الموبايل غير صحيح' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO users (full_name, phone, email, password_hash, role, governorate_id)
       VALUES ($1, $2, $3, $4, 'citizen', $5)
       RETURNING id, full_name, phone, email, role, agency_id, governorate_id`,
      [full_name.trim(), normalizedPhone, email || null, passwordHash, governorate_id || null]
    );

    const user = result.rows[0];
    res.status(201).json({ user, token: makeToken(user) });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'رقم الموبايل أو الإيميل مسجل بالفعل' });
    }
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// تسجيل حساب موظف جهة (بيستنى موافقة الإدارة)
router.post('/register-staff', authLimit, async (req, res) => {
  try {
    const { full_name, phone, email, password, agency_code } = req.body;

    if (!full_name || !phone || !password || !agency_code) {
      return res.status(400).json({ error: 'كل البيانات مطلوبة بما فيها كود الجهة' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'كلمة المرور لازم تكون 8 حروف على الأقل' });
    }
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      return res.status(400).json({ error: 'رقم الموبايل غير صحيح' });
    }

    const agency = await pool.query(
      'SELECT id FROM agencies WHERE agency_code = $1',
      [String(agency_code).trim().toUpperCase()]
    );
    if (!agency.rows[0]) {
      return res.status(400).json({ error: 'كود الجهة غير صحيح' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await pool.query(
      `INSERT INTO users (full_name, phone, email, password_hash, role, agency_id, is_active, account_status)
       VALUES ($1, $2, $3, $4, 'agency_staff', $5, FALSE, 'pending')`,
      [full_name.trim(), normalizedPhone, email || null, passwordHash, agency.rows[0].id]
    );

    res.status(201).json({ message: 'تم إنشاء الحساب، وهيتفعل بعد موافقة الإدارة' });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'رقم الموبايل أو الإيميل مسجل بالفعل' });
    }
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// تسجيل الدخول (برقم الموبايل أو البريد الإلكتروني)
router.post('/login', authLimit, async (req, res) => {
  try {
    const { password, agency_code, account_type } = req.body;
    const ident = String(req.body.identifier ?? req.body.phone ?? '').trim();
    const byEmail = ident.includes('@');
    const normalizedPhone = byEmail ? null : normalizePhone(ident);

    if ((!byEmail && !normalizedPhone) || !password) {
      return res.status(400).json({ error: 'رقم الموبايل أو البريد الإلكتروني وكلمة المرور مطلوبين' });
    }

    const result = await pool.query(
      `SELECT id, full_name, phone, email, role, agency_id, governorate_id,
              password_hash, is_active, account_status
         FROM users
        WHERE ${byEmail ? 'lower(email) = lower($1)' : 'phone = $1'} AND deleted_at IS NULL`,
      [byEmail ? ident : normalizedPhone]
    );

    const failKey = clientIp(req) + '|' + (byEmail ? ident.toLowerCase() : normalizedPhone);
    if (loginFails.blocked(failKey)) {
      return res.status(429).json({ error: 'محاولات دخول كتيرة غلط، حاول بعد 15 دقيقة' });
    }

    const user = result.rows[0];
    const ok = user && (await bcrypt.compare(password, user.password_hash));

    if (!ok) {
      loginFails.add(failKey);
      return res.status(401).json({ error: 'بيانات الدخول أو كلمة المرور غير صحيحة' });
    }
    if (!user.is_active) {
      const msgByStatus = {
        rejected: 'تم رفض طلب تسجيل الحساب، تواصل مع الإدارة لمزيد من التفاصيل',
        suspended: 'تم إيقاف الحساب مؤقتًا من الإدارة، تواصل مع الإدارة لإعادة التفعيل',
      };
      return res.status(403).json({ error: msgByStatus[user.account_status] || 'حسابك في انتظار موافقة الإدارة' });
    }

    // دخول موظف جهة: لازم الحساب يكون موظف وكود الجهة يطابق جهته
    if (account_type === 'staff') {
      if (user.role !== 'agency_staff') {
        return res.status(403).json({ error: 'هذا الحساب ليس حساب موظف جهة' });
      }
      const ag = await pool.query('SELECT agency_code FROM agencies WHERE id = $1', [user.agency_id]);
      const real = String(ag.rows[0]?.agency_code || '').trim().toUpperCase();
      if (!agency_code || String(agency_code).trim().toUpperCase() !== real) {
        return res.status(401).json({ error: 'كود الجهة غير صحيح' });
      }
    }

    loginFails.clear(failKey);
    delete user.password_hash;
    delete user.is_active;
    delete user.account_status;
    res.json({ user, token: makeToken(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// بيانات المستخدم الحالي (مسار محمي)
router.get('/me', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, full_name, phone, email, role, agency_id, governorate_id, trust_score
       FROM users WHERE id = $1 AND deleted_at IS NULL`,
      [req.user.id]
    );
    if (!result.rows[0]) {
      return res.status(404).json({ error: 'المستخدم غير موجود' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

module.exports = router;