const express = require('express');
const pool = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { notifyReport } = require('../notify');

const router = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// حالة التقييم وإعادة الفتح للبلاغ ده بالنسبة للمستخدم الحالي
router.get('/:id', requireAuth, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم البلاغ غير صحيح' });
  try {
    const r = await pool.query(
      'SELECT user_id, status FROM reports WHERE id = $1 AND deleted_at IS NULL',
      [req.params.id]
    );
    const rep = r.rows[0];
    if (!rep) return res.status(404).json({ error: 'البلاغ غير موجود' });
    const isOwner = rep.user_id === req.user.id;
    const rt = await pool.query(
      'SELECT rating, comment FROM report_feedback WHERE report_id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    const rating = rt.rows[0] || null;
    res.json({
      is_owner: isOwner,
      rating,
      can_rate: isOwner && ['resolved', 'closed'].includes(rep.status) && !rating,
      can_reopen: isOwner && rep.status === 'resolved',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// تقييم البلاغ بعد الحل
router.post('/:id/rate', requireAuth, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم البلاغ غير صحيح' });
  const rating = parseInt(req.body.rating, 10);
  if (!(rating >= 1 && rating <= 5)) return res.status(400).json({ error: 'التقييم من 1 إلى 5' });
  const comment = req.body.comment ? String(req.body.comment).trim().slice(0, 1000) : null;
  try {
    const r = await pool.query(
      'SELECT user_id, status FROM reports WHERE id = $1 AND deleted_at IS NULL',
      [req.params.id]
    );
    const rep = r.rows[0];
    if (!rep) return res.status(404).json({ error: 'البلاغ غير موجود' });
    if (rep.user_id !== req.user.id) return res.status(403).json({ error: 'التقييم لصاحب البلاغ فقط' });
    if (!['resolved', 'closed'].includes(rep.status)) {
      return res.status(400).json({ error: 'تقدر تقيّم بعد حل البلاغ' });
    }
    await pool.query(
      `INSERT INTO report_feedback (report_id, user_id, rating, comment) VALUES ($1, $2, $3, $4)`,
      [req.params.id, req.user.id, rating, comment]
    );
    res.status(201).json({ message: 'شكراً على تقييمك' });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'قيّمت البلاغ ده قبل كده' });
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// إعادة فتح البلاغ لو المشكلة لسه موجودة
router.post('/:id/reopen', requireAuth, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم البلاغ غير صحيح' });
  const reason = req.body.reason ? String(req.body.reason).trim().slice(0, 1000) : '';
  if (reason.length < 3) return res.status(400).json({ error: 'اكتب سبب إعادة الفتح' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query(
      `SELECT id, tracking_code, user_id, status, agency_id FROM reports
        WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
      [req.params.id]
    );
    const rep = r.rows[0];
    if (!rep) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'البلاغ غير موجود' });
    }
    if (rep.user_id !== req.user.id) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'إعادة الفتح لصاحب البلاغ فقط' });
    }
    if (rep.status !== 'resolved') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'تقدر تعيد فتح البلاغ بعد ما يتحل بس' });
    }
    await client.query(
      `UPDATE reports SET status = 'reopened', resolved_at = NULL WHERE id = $1`,
      [rep.id]
    );
    await client.query(
      `INSERT INTO report_status_history (report_id, status, notes, changed_by)
       VALUES ($1, 'reopened', $2, $3)`,
      [rep.id, reason, req.user.id]
    );
    await notifyReport(client, rep.id, 'تم إعادة فتح بلاغك', `بلاغ ${rep.tracking_code}: ${reason}`);

    // إشعار لموظفي الجهة: المواطن أعاد فتح البلاغ (فشله ما يمنعش إعادة الفتح)
    await client.query('SAVEPOINT notify_agency');
    try {
      await client.query(
        `INSERT INTO notifications (user_id, report_id, link_url, title_ar, body_ar)
         SELECT u.id, $1::uuid, $2::text, 'تمت إعادة فتح بلاغ', $3::text
           FROM users u
          WHERE u.role = 'agency_staff' AND u.agency_id = $4
            AND u.is_active = TRUE AND u.deleted_at IS NULL`,
        [rep.id, `/staff/reports?open=${rep.id}`, `بلاغ ${rep.tracking_code}: ${reason}`.slice(0, 300), rep.agency_id]
      );
      await client.query('RELEASE SAVEPOINT notify_agency');
    } catch (nErr) {
      await client.query('ROLLBACK TO SAVEPOINT notify_agency');
      console.error('agency reopen notification failed:', nErr.message);
    }

    await client.query('COMMIT');
    res.json({ tracking_code: rep.tracking_code, status: 'reopened' });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  } finally {
    client.release();
  }
});

module.exports = router;
