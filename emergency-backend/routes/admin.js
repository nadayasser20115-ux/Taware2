const express = require('express');
const pool = require('../db');
const requireAuth = require('../middleware/requireAuth');

const router = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function requireAdmin(req, res, next) {
  try {
    const r = await pool.query(
      'SELECT role, is_active FROM users WHERE id = $1 AND deleted_at IS NULL',
      [req.user.id]
    );
    const u = r.rows[0];
    if (!u || u.role !== 'admin' || !u.is_active) {
      return res.status(403).json({ error: 'الصفحة دي للإدارة فقط' });
    }
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
}
const guard = [requireAuth, requireAdmin];

// حسابات الموظفين (المنتظرة أولاً)
router.get('/staff', guard, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT u.id, u.full_name, u.phone, u.email, u.is_active, u.agency_id, a.name_ar AS agency_name
         FROM users u LEFT JOIN agencies a ON a.id = u.agency_id
        WHERE u.role = 'agency_staff' AND u.deleted_at IS NULL
        ORDER BY u.is_active, u.full_name`
    );
    res.json(r.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// تفعيل / إيقاف موظف
router.post('/staff/:id/active', guard, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم المستخدم غير صحيح' });
  if (typeof req.body.active !== 'boolean') return res.status(400).json({ error: 'القيمة غير صحيحة' });
  try {
    const r = await pool.query(
      `UPDATE users SET is_active = $1
        WHERE id = $2 AND role = 'agency_staff' AND deleted_at IS NULL RETURNING id, is_active`,
      [req.body.active, req.params.id]
    );
    if (!r.rows[0]) return res.status(404).json({ error: 'الموظف غير موجود' });
    res.json(r.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// حذف حساب موظف (حذف ناعم: بيتشال من القوائم والدخول بس البيانات محفوظة)
router.delete('/staff/:id', guard, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم المستخدم غير صحيح' });
  try {
    const r = await pool.query(
      `UPDATE users SET deleted_at = now(), is_active = FALSE
        WHERE id = $1 AND role = 'agency_staff' AND deleted_at IS NULL RETURNING id`,
      [req.params.id]
    );
    if (!r.rows[0]) return res.status(404).json({ error: 'الموظف غير موجود' });
    res.json({ deleted: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// إحصائيات كل الجهات للوحة تحكم الإدارة
router.get('/stats', guard, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT a.id, a.name_ar,
              COUNT(r.id) FILTER (WHERE r.status <> 'merged')::int AS total,
              COUNT(r.id) FILTER (WHERE r.status IN ('resolved','closed'))::int AS resolved,
              COUNT(r.id) FILTER (WHERE r.status IN ('received','under_review','reopened'))::int AS pending,
              COUNT(r.id) FILTER (WHERE r.status = 'in_progress')::int AS in_progress,
              (SELECT COUNT(*)::int FROM users u
                WHERE u.agency_id = a.id AND u.role = 'agency_staff' AND u.deleted_at IS NULL AND u.is_active) AS staff_count
         FROM agencies a
         LEFT JOIN reports r ON r.agency_id = a.id AND r.deleted_at IS NULL
        GROUP BY a.id, a.name_ar
        ORDER BY a.id`
    );
    res.json(r.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// رسائل التواصل والدعم
router.get('/messages', guard, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT id, type, full_name, phone, email, subject, message, status, created_at
         FROM contact_messages ORDER BY (status = 'new') DESC, created_at DESC LIMIT 100`
    );
    res.json(r.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

router.post('/messages/:id/done', guard, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم الرسالة غير صحيح' });
  try {
    await pool.query(`UPDATE contact_messages SET status = 'done' WHERE id = $1`, [req.params.id]);
    res.json({ status: 'done' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

module.exports = router;
