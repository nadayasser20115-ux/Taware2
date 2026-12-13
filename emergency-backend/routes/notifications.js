const express = require('express');
const pool = require('../db');
const requireAuth = require('../middleware/requireAuth');

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, report_id, contact_message_id, link_url, title_ar, body_ar, is_read, created_at
         FROM notifications WHERE user_id = $1
        ORDER BY created_at DESC LIMIT 50`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

router.get('/unread-count', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND is_read = FALSE',
      [req.user.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// للتنبيهات الصوتية: آخر إشعار + بلاغات SOS اللي لسه ما اتفتحتش (موظفي الجهات بس)
router.get('/alerts', requireAuth, async (req, res) => {
  try {
    const base = await pool.query(
      `SELECT COUNT(*) FILTER (WHERE is_read = FALSE)::int AS unread,
              COALESCE(MAX(id), 0) AS latest_id
         FROM notifications WHERE user_id = $1`,
      [req.user.id]
    );
    const sos = await pool.query(
      `SELECT n.id AS notification_id, n.report_id, r.tracking_code, n.link_url
         FROM notifications n
         JOIN users u ON u.id = n.user_id AND u.role = 'agency_staff' AND u.is_active = TRUE
         JOIN reports r ON r.id = n.report_id AND r.is_sos = TRUE AND r.deleted_at IS NULL
        WHERE n.user_id = $1 AND n.is_read = FALSE AND n.title_ar = 'بلاغ SOS عاجل'
          AND r.status NOT IN ('resolved', 'closed', 'rejected', 'merged')
        ORDER BY n.created_at DESC LIMIT 5`,
      [req.user.id]
    );
    res.json({
      unread: base.rows[0].unread,
      latest_id: Number(base.rows[0].latest_id),
      sos: sos.rows.map((x) => ({ ...x, notification_id: Number(x.notification_id) })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

router.post('/read-all', requireAuth, async (req, res) => {
  try {
    await pool.query(
      'UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE',
      [req.user.id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

router.post('/:id/read', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'رقم غير صحيح' });
    await pool.query(
      'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2',
      [id, req.user.id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

module.exports = router;