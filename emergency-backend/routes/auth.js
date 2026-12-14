const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { clientIp, makeCounter, ipLimiter } = require('../middleware/rateLimit');
const crypto = require('crypto');
const { sendOtpEmail } = require('../mailer');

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

// ===== التحقق من الإيميل بكود OTP (batch-20-email-otp.sql) =====
// OTP_REQUIRED=false في .env بيوقف الشرط ده (للتجربة بس)
const OTP_ON = () => process.env.OTP_REQUIRED !== 'false';
const OTP_TTL_MS = 5 * 60 * 1000;
const otpSecret = () => process.env.JWT_SECRET + ':email-verify'; // سر مختلف عشان توكن التحقق ما يتقبلش كتوكن دخول
const otpHash = (email, code) => crypto.createHmac('sha256', otpSecret()).update(`${email}:${code}`).digest('hex');
const otpSendLimit = ipLimiter(10, 15 * 60 * 1000, 'محاولات كتيرة، حاول بعد شوية');
const otpVerifyLimit = ipLimiter(30, 15 * 60 * 1000, 'محاولات كتيرة، حاول بعد شوية');

// توحيد الإيميل: حروف صغيرة + فحص شكل بسيط. بيرجّع null لو فاضي أو غلط
function normalizeEmail(input) {
  const e = String(input || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254 ? e : null;
}

function isEmailVerified(req, email) {
  try {
    const p = jwt.verify(String(req.body.verification_token || ''), otpSecret());
    return p.purpose === 'email_verified' && p.email === email;
  } catch {
    return false;
  }
}

// فحص الإيميل وقت التسجيل: لو OTP شغال الإيميل مطلوب ولازم يكون متحقق منه
function checkSignupEmail(req) {
  const raw = req.body.email;
  const email = normalizeEmail(raw);
  if (raw && String(raw).trim() && !email) return { status: 400, body: { error: 'الإيميل غير صحيح' } };
  if (OTP_ON()) {
    if (!email) return { status: 400, body: { error: 'الإيميل مطلوب عشان نبعتلك كود التحقق' } };
    if (!isEmailVerified(req, email)) return { status: 400, body: NOT_VERIFIED };
  }
  return { email };
}

async function markVerified(email) {
  if (!OTP_ON() || !email) return;
  try { await pool.query('UPDATE users SET email_verified_at = now() WHERE lower(email) = $1', [email]); } catch { /* العمود لسه ما اتعملش */ }
}
const NOT_VERIFIED = { error: 'لازم تتحقق من الإيميل بالكود الأول', code: 'email_not_verified' };

// 1) إرسال كود على الإيميل
router.post('/otp/send', otpSendLimit, async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!email) return res.status(400).json({ error: 'الإيميل غير صحيح' });
    const phone = req.body.phone ? normalizePhone(req.body.phone) : null; // اختياري: بس عشان نكشف التكرار بدري

    const exists = await pool.query(
      'SELECT 1 FROM users WHERE (lower(email) = $1 OR ($2::text IS NOT NULL AND phone = $2)) AND deleted_at IS NULL',
      [email, phone]
    );
    if (exists.rows[0]) return res.status(409).json({ error: 'رقم الموبايل أو الإيميل مسجل بالفعل' });

    await pool.query("DELETE FROM phone_otps WHERE created_at < now() - interval '1 hour'");
    const recent = await pool.query(
      "SELECT created_at FROM phone_otps WHERE email = $1 AND created_at > now() - interval '1 hour' ORDER BY created_at DESC",
      [email]
    );
    if (recent.rows.length >= 5) return res.status(429).json({ error: 'وصلت للحد الأقصى من الأكواد، حاول بعد ساعة' });
    if (recent.rows[0] && Date.now() - new Date(recent.rows[0].created_at).getTime() < 60 * 1000) {
      return res.status(429).json({ error: 'استنى دقيقة قبل ما تطلب كود جديد' });
    }

    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const ins = await pool.query(
      'INSERT INTO phone_otps (email, code_hash, expires_at) VALUES ($1, $2, $3) RETURNING id',
      [email, otpHash(email, code), new Date(Date.now() + OTP_TTL_MS)]
    );
    try {
      await sendOtpEmail(email, code);
    } catch (mailErr) {
      console.error('mail failed:', mailErr.message);
      await pool.query('DELETE FROM phone_otps WHERE id = $1', [ins.rows[0].id]);
      return res.status(502).json({ error: 'تعذر إرسال الإيميل، حاول بعد شوية' });
    }
    // كود تجريبي في الرد: بس لو مفيش مزوّد إيميل حقيقي ومفعّل OTP_DEV_ECHO=true صراحةً
    const echo = (process.env.MAIL_PROVIDER || 'console') === 'console' && process.env.OTP_DEV_ECHO === 'true';
    res.json({ ok: true, expires_in: OTP_TTL_MS / 1000, ...(echo ? { dev_code: code } : {}) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// 2) التحقق من الكود → بيرجّع توكن تحقق صالح 15 دقيقة بيتبعت مع التسجيل
router.post('/otp/verify', otpVerifyLimit, async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const code = String(req.body.code || '').trim();
    if (!email || !/^\d{6}$/.test(code)) return res.status(400).json({ error: 'الكود لازم يكون 6 أرقام' });

    const r = await pool.query(
      'SELECT id, code_hash, attempts FROM phone_otps WHERE email = $1 AND expires_at > now() ORDER BY created_at DESC LIMIT 1',
      [email]
    );
    const row = r.rows[0];
    if (!row || row.attempts >= 5) return res.status(400).json({ error: 'الكود منتهي أو المحاولات خلصت، اطلب كود جديد' });

    const a = Buffer.from(otpHash(email, code));
    const b = Buffer.from(row.code_hash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      await pool.query('UPDATE phone_otps SET attempts = attempts + 1 WHERE id = $1', [row.id]);
      return res.status(400).json({ error: 'الكود غير صحيح' });
    }
    await pool.query('DELETE FROM phone_otps WHERE email = $1', [email]);
    const token = jwt.sign({ purpose: 'email_verified', email }, otpSecret(), { expiresIn: '15m' });
    res.json({ verification_token: token });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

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
    const chk = checkSignupEmail(req);
    if (chk.status) return res.status(chk.status).json(chk.body);
    const normalizedEmail = chk.email;

    const passwordHash = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO users (full_name, phone, email, password_hash, role, governorate_id)
       VALUES ($1, $2, $3, $4, 'citizen', $5)
       RETURNING id, full_name, phone, email, role, agency_id, governorate_id`,
      [full_name.trim(), normalizedPhone, normalizedEmail, passwordHash, governorate_id || null]
    );

    const user = result.rows[0];
    await markVerified(normalizedEmail);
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
    const chk = checkSignupEmail(req);
    if (chk.status) return res.status(chk.status).json(chk.body);
    const normalizedEmail = chk.email;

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
      [full_name.trim(), normalizedPhone, normalizedEmail, passwordHash, agency.rows[0].id]
    );
    await markVerified(normalizedEmail);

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