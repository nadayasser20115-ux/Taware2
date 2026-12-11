const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const requireAuth = require('../middleware/requireAuth');

const router = express.Router();
const TYPES = ['contact', 'technical', 'password_reset'];

// رسالة دعم / تواصل / طلب استعادة كلمة المرور (مفتوحة حتى من غير تسجيل دخول)
router.post('/', async (req, res) => {
  try {
    const { full_name, phone, email, type, subject, message } = req.body;

    let userId = null;
    const header = req.headers.authorization || '';
    if (header.startsWith('Bearer ')) {
      try {
        userId = jwt.verify(header.slice(7), process.env.JWT_SECRET).id;
      } catch {
        userId = null;
      }
    }

    const t = TYPES.includes(type) ? type : 'contact';
    const text = String(message || '').trim();
    if (text.length < 5) return res.status(400).json({ error: 'اكتب رسالتك (5 حروف على الأقل)' });
    if (!userId && !phone && !email) {
      return res.status(400).json({ error: 'اكتب رقم الموبايل أو الإيميل عشان نقدر نرد عليك' });
    }
    if (email && !/^\S+@\S+\.\S+$/.test(String(email))) {
      return res.status(400).json({ error: 'البريد الإلكتروني غير صحيح' });
    }

    const ins = await pool.query(
      `INSERT INTO contact_messages (user_id, full_name, phone, email, type, subject, message)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        userId ? String(userId) : null,
        full_name ? String(full_name).trim().slice(0, 100) : null,
        phone ? String(phone).trim().slice(0, 30) : null,
        email ? String(email).trim().slice(0, 150) : null,
        t,
        subject ? String(subject).trim().slice(0, 150) : null,
        text.slice(0, 3000),
      ]
    );
    // إشعار لكل أدمن مفعّل: رسالة جديدة (مواطن أو جهة) + لينك يفتح الرسالة مباشرة
    try {
      let senderRole = null;
      if (userId) {
        const sr = await pool.query('SELECT role FROM users WHERE id = $1 AND deleted_at IS NULL', [userId]);
        senderRole = sr.rows[0]?.role || null;
      }
      const isAuthority = senderRole === 'agency_staff';
      const who = full_name ? String(full_name).trim().slice(0, 60) : (isAuthority ? 'جهة' : 'مواطن');
      const preview = text.length > 100 ? `${text.slice(0, 100)}...` : text;
      await pool.query(
        `INSERT INTO notifications (user_id, report_id, contact_message_id, link_url, title_ar, body_ar)
         SELECT u.id, NULL::uuid, $1::uuid, $2::text, $3::text, $4::text
           FROM users u
          WHERE u.role = 'admin' AND u.is_active = TRUE AND u.deleted_at IS NULL`,
        [
          ins.rows[0].id,
          `/admin/messages?msg=${ins.rows[0].id}`,
          isAuthority ? 'رسالة جديدة من جهة' : 'رسالة جديدة من مواطن',
          `${who}: ${preview}`,
        ]
      );
    } catch (nErr) {
      // فشل الإشعار ما يمنعش وصول الرسالة نفسها
      console.error('admin notification failed:', nErr.message);
    }

    res.status(201).json({ message: 'تم إرسال رسالتك', id: ins.rows[0].id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// محادثات المستخدم الحالي مع الدعم (رسائله + ردود الإدارة عليها)
router.get('/mine', requireAuth, async (req, res) => {
  try {
    const msgs = await pool.query(
      `SELECT id, type, subject, message, status, created_at
         FROM contact_messages
        WHERE user_id::text = $1::text
        ORDER BY created_at ASC
        LIMIT 200`,
      [req.user.id]
    );
    const ids = msgs.rows.map((m) => m.id);
    let replies = [];
    if (ids.length) {
      const r = await pool.query(
        `SELECT id, message_id, body, created_at
           FROM contact_message_replies
          WHERE message_id = ANY($1::uuid[])
          ORDER BY created_at ASC`,
        [ids]
      );
      replies = r.rows;
    }
    res.json(msgs.rows.map((m) => ({ ...m, replies: replies.filter((r) => r.message_id === m.id) })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// المستخدم فتح المحادثة: نعلّم إشعارات الرد الخاصة بيها كمقروءة (بس لصاحب الرسالة)
router.post('/:id/seen', requireAuth, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم الرسالة غير صحيح' });
  try {
    await pool.query(
      `UPDATE notifications SET is_read = TRUE
        WHERE user_id = $1 AND contact_message_id = $2::uuid AND is_read = FALSE`,
      [req.user.id, req.params.id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

module.exports = router;
