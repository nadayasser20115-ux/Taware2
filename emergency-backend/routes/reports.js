const express = require('express');
const pool = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { recalcPriority } = require('../priority');

const router = express.Router();

const CLOSED = ['resolved', 'closed', 'merged', 'rejected'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validCoords(lat, lng) {
  return (
    Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
  );
}

// 1) هل في بلاغات مكررة قريبة؟
router.post('/check-duplicates', requireAuth, async (req, res) => {
  try {
    const agencyId = Number(req.body.agency_id);
    const lat = Number(req.body.latitude);
    const lng = Number(req.body.longitude);
    if (!Number.isInteger(agencyId) || !validCoords(lat, lng)) {
      return res.status(400).json({ error: 'بيانات الجهة أو الموقع غير صحيحة' });
    }

    const dup = await pool.query(
      'SELECT id FROM find_duplicate_reports($1, $2, $3)',
      [agencyId, lat, lng]
    );
    if (dup.rows.length === 0) return res.json([]);

    const details = await pool.query(
      `SELECT id, tracking_code, status, description, address_text,
              reporters_count, created_at
         FROM reports
        WHERE id = ANY($1::uuid[])
        ORDER BY created_at DESC`,
      [dup.rows.map((r) => r.id)]
    );
    res.json(details.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// 2) إرسال بلاغ جديد
router.post('/', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    const b = req.body;
    const agencyId = Number(b.agency_id);
    const lat = Number(b.latitude);
    const lng = Number(b.longitude);
    const subtypeIds = Array.isArray(b.subtype_ids) ? b.subtype_ids.map(Number) : [];
    const isUnknown = !!b.is_unknown_subtype;
    const isSos = !!b.is_sos;
    const idemKey = b.idempotency_key ? String(b.idempotency_key).slice(0, 100) : null;
    const description = b.description ? String(b.description).trim().slice(0, 2000) : null;
    const addressText = b.address_text ? String(b.address_text).trim().slice(0, 500) : null;

    if (!Number.isInteger(agencyId) || !validCoords(lat, lng)) {
      return res.status(400).json({ error: 'بيانات الجهة أو الموقع غير صحيحة' });
    }
    if (subtypeIds.some((n) => !Number.isInteger(n))) {
      return res.status(400).json({ error: 'خيارات المشكلة غير صحيحة' });
    }
    if (!isUnknown && !isSos && subtypeIds.length === 0) {
      return res.status(400).json({ error: 'اختار نوع المشكلة أو "لا أعرف نوع المشكلة"' });
    }

    // منع التكرار لو الطلب اتبعت مرتين (وضع الأوفلاين)
    if (idemKey) {
      const existing = await client.query(
        `SELECT id, tracking_code, status, priority_level
           FROM reports WHERE idempotency_key = $1 AND user_id = $2`,
        [idemKey, req.user.id]
      );
      if (existing.rows[0]) {
        return res.json({ report: existing.rows[0], already_submitted: true });
      }
    }

    const agency = await client.query('SELECT 1 FROM agencies WHERE id = $1', [agencyId]);
    if (agency.rows.length === 0) {
      return res.status(400).json({ error: 'الجهة غير موجودة' });
    }

    // الخيارات لازم تكون تابعة للجهة المختارة
    if (subtypeIds.length > 0) {
      const ok = await client.query(
        `SELECT COUNT(*)::int AS n FROM agency_subtypes
          WHERE agency_id = $1 AND id = ANY($2::int[])`,
        [agencyId, subtypeIds]
      );
      if (ok.rows[0].n !== new Set(subtypeIds).size) {
        return res.status(400).json({ error: 'الخيارات المختارة مش تابعة للجهة دي' });
      }
    }

    await client.query('BEGIN');

    const ins = await client.query(
      `INSERT INTO reports
         (user_id, agency_id, governorate_id, description, address_text,
          latitude, longitude, is_unknown_subtype, is_sos, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id, tracking_code`,
      [req.user.id, agencyId, b.governorate_id || null, description, addressText,
       lat, lng, isUnknown, isSos, idemKey]
    );
    const report = ins.rows[0];

    if (subtypeIds.length > 0) {
      await client.query(
        `INSERT INTO report_selected_subtypes (report_id, subtype_id)
         SELECT $1::uuid, UNNEST($2::int[]) ON CONFLICT DO NOTHING`,
        [report.id, subtypeIds]
      );
    }

    await client.query(
      `INSERT INTO report_status_history (report_id, status, notes, changed_by)
       VALUES ($1, 'received', 'تم استلام البلاغ', $2)`,
      [report.id, req.user.id]
    );

    await recalcPriority(client, report.id);

    const final = await client.query(
      `SELECT id, tracking_code, status, priority_score, priority_level, created_at
         FROM reports WHERE id = $1`,
      [report.id]
    );

    await client.query('COMMIT');
    res.status(201).json({ report: final.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      return res.status(409).json({ error: 'البلاغ ده اتبعت قبل كده' });
    }
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  } finally {
    client.release();
  }
});

// 3) الانضمام لبلاغ موجود
router.post('/:id/join', requireAuth, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'رقم البلاغ غير صحيح' });
  }
  const client = await pool.connect();
  try {
    const found = await client.query(
      `SELECT id, user_id, status, master_report_id
         FROM reports WHERE id = $1 AND deleted_at IS NULL`,
      [req.params.id]
    );
    const rep = found.rows[0];
    if (!rep) return res.status(404).json({ error: 'البلاغ غير موجود' });

    // لو البلاغ اتدمج في بلاغ رئيسي، انضم للرئيسي
    const targetId = rep.master_report_id || rep.id;

    const target = await client.query(
      'SELECT id, user_id, status FROM reports WHERE id = $1 AND deleted_at IS NULL',
      [targetId]
    );
    const t = target.rows[0];
    if (!t) return res.status(404).json({ error: 'البلاغ غير موجود' });
    if (CLOSED.includes(t.status)) {
      return res.status(400).json({ error: 'البلاغ ده اتقفل ومينفعش تنضم له' });
    }
    if (t.user_id === req.user.id) {
      return res.status(400).json({ error: 'ده بلاغك إنت' });
    }

    await client.query('BEGIN');
    const ins = await client.query(
      `INSERT INTO report_followers (report_id, user_id)
       VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING report_id`,
      [targetId, req.user.id]
    );
    if (ins.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'إنت منضم للبلاغ ده بالفعل' });
    }
    await recalcPriority(client, targetId); // الـ trigger حدّث reporters_count
    const out = await client.query(
      `SELECT tracking_code, reporters_count, priority_level
         FROM reports WHERE id = $1`,
      [targetId]
    );
    await client.query('COMMIT');
    res.json({ message: 'تم انضمامك للبلاغ', report: out.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  } finally {
    client.release();
  }
});

// 4) بلاغاتي (اللي عملتها واللي انضميت لها)
router.get('/mine', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT r.id, r.tracking_code, r.status, r.priority_level, r.description,
              r.created_at, a.name_ar AS agency_name_ar,
              (r.user_id = $1) AS is_owner
         FROM reports r
         JOIN agencies a ON a.id = r.agency_id
        WHERE r.deleted_at IS NULL
          AND (r.user_id = $1
               OR EXISTS (SELECT 1 FROM report_followers f
                           WHERE f.report_id = r.id AND f.user_id = $1))
        ORDER BY r.created_at DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// 5) تتبع بلاغ بالكود (مثلاً EM-2026-00001)
router.get('/track/:code', requireAuth, async (req, res) => {
  try {
    const rep = await pool.query(
      `SELECT r.id, r.tracking_code, r.status, r.description, r.address_text,
              r.latitude, r.longitude, r.priority_level, r.reporters_count,
              r.created_at, r.resolved_at, r.user_id, r.agency_id,
              a.name_ar AS agency_name_ar
         FROM reports r
         JOIN agencies a ON a.id = r.agency_id
        WHERE r.tracking_code = $1 AND r.deleted_at IS NULL`,
      [req.params.code.toUpperCase()]
    );
    const r = rep.rows[0];
    if (!r) return res.status(404).json({ error: 'البلاغ غير موجود' });

    // مين يقدر يشوف البلاغ: صاحبه، المنضمين، موظف نفس الجهة، الأدمن
    let allowed =
      req.user.role === 'admin' ||
      r.user_id === req.user.id ||
      (req.user.role === 'agency_staff' && req.user.agency_id === r.agency_id);
    if (!allowed) {
      const f = await pool.query(
        'SELECT 1 FROM report_followers WHERE report_id = $1 AND user_id = $2',
        [r.id, req.user.id]
      );
      allowed = f.rows.length > 0;
    }
    if (!allowed) return res.status(403).json({ error: 'مش مسموحلك تشوف البلاغ ده' });

    const history = await pool.query(
      `SELECT status, notes, created_at
         FROM report_status_history WHERE report_id = $1 ORDER BY created_at`,
      [r.id]
    );
    const subtypes = await pool.query(
      `SELECT st.title_ar FROM report_selected_subtypes rs
         JOIN agency_subtypes st ON st.id = rs.subtype_id
        WHERE rs.report_id = $1`,
      [r.id]
    );

    delete r.user_id;
    res.json({ ...r, subtypes: subtypes.rows.map((s) => s.title_ar), history: history.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

module.exports = router;