const express = require('express');
const pool = require('../db');
const requireStaff = require('../middleware/requireStaff');
const { recalcPriority } = require('../priority');
const { notifyReport } = require('../notify');

const router = express.Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALL_STATUSES = ['received', 'under_review', 'in_progress', 'resolved', 'closed', 'merged', 'rejected', 'reopened'];
const ACTIVE = ['received', 'under_review', 'in_progress', 'reopened'];

const STATUS_AR = {
  received: 'تم استلام بلاغك',
  under_review: 'بلاغك قيد المراجعة',
  in_progress: 'جاري التعامل مع بلاغك',
  resolved: 'تم حل بلاغك',
  closed: 'تم إغلاق بلاغك',
  rejected: 'تم رفض بلاغك',
  reopened: 'تم إعادة فتح بلاغك',
};

// الانتقالات المسموحة للموظف (الدمج بيتعمل من مسار الدمج بس)
const TRANSITIONS = {
  received: ['under_review', 'in_progress', 'resolved', 'rejected'],
  under_review: ['in_progress', 'resolved', 'rejected'],
  in_progress: ['resolved', 'rejected'],
  reopened: ['under_review', 'in_progress', 'resolved', 'rejected'],
  resolved: ['closed'],
  closed: [],
  rejected: [],
  merged: [],
};

// 1) بلاغات جهة الموظف مرتبة بالأولوية
router.get('/reports', requireStaff, async (req, res) => {
  try {
    const params = [req.staff.agency_id];
    let statusSql = `AND r.status IN ('received','under_review','in_progress','reopened')`;
    if (req.query.status) {
      if (!ALL_STATUSES.includes(req.query.status)) {
        return res.status(400).json({ error: 'الحالة غير صحيحة' });
      }
      params.push(req.query.status);
      statusSql = `AND r.status = $${params.length}`;
    }
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    params.push(limit, offset);

    const result = await pool.query(
      `SELECT r.id, r.tracking_code, r.status, r.priority_score, r.priority_level,
              r.is_sos, r.reporters_count, r.description, r.address_text,
              r.latitude, r.longitude, r.created_at,
              COALESCE((SELECT json_agg(st.title_ar)
                          FROM report_selected_subtypes rs
                          JOIN agency_subtypes st ON st.id = rs.subtype_id
                         WHERE rs.report_id = r.id), '[]') AS subtypes
         FROM reports r
        WHERE r.agency_id = $1 AND r.deleted_at IS NULL ${statusSql}
        ORDER BY r.is_sos DESC, r.priority_score DESC, r.created_at ASC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// 2) تفاصيل بلاغ
router.get('/reports/:id', requireStaff, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'رقم البلاغ غير صحيح' });
  }
  try {
    const rep = await pool.query(
      `SELECT r.id, r.tracking_code, r.status, r.priority_score, r.priority_level,
              r.is_sos, r.is_unknown_subtype, r.reporters_count, r.description,
              r.address_text, r.latitude, r.longitude, r.rejection_reason,
              r.master_report_id, r.created_at, r.resolved_at,
              COALESCE(u.full_name, r.guest_name) AS reporter_name,
              COALESCE(r.guest_phone, u.phone) AS reporter_phone
         FROM reports r
         LEFT JOIN users u ON u.id = r.user_id
        WHERE r.id = $1 AND r.agency_id = $2 AND r.deleted_at IS NULL`,
      [req.params.id, req.staff.agency_id]
    );
    const r = rep.rows[0];
    if (!r) return res.status(404).json({ error: 'البلاغ غير موجود' });

    // الموظف فتح البلاغ: إشعار البلاغ ده عنده يتعلّم مقروء (وبكده يتقفل صوت الإنذار عنده)
    try {
      await pool.query(
        'UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND report_id = $2 AND is_read = FALSE',
        [req.staff.id, r.id]
      );
    } catch (nErr) {
      console.error(nErr.message);
    }

    // الجهة فتحت البلاغ = تأكيد الاستلام للمواطن (بيتسجّل أول مرة بس) + بيانات الـ SOS المشترك
    let sosInfo = null;
    let openedAt = null;
    let arrivedAt = null;
    try {
      const ex = await pool.query(
        `UPDATE reports SET first_opened_at = COALESCE(first_opened_at, now())
          WHERE id = $1 RETURNING first_opened_at, arrived_at, sos_incident_id`,
        [r.id]
      );
      openedAt = ex.rows[0]?.first_opened_at || null;
      arrivedAt = ex.rows[0]?.arrived_at || null;
      if (ex.rows[0]?.sos_incident_id) {
        const o = await pool.query(
          `SELECT i.ref_code,
                  (SELECT COALESCE(json_agg(json_build_object(
                            'agency', a.name_ar, 'status', x.status, 'arrived', x.arrived_at IS NOT NULL
                          ) ORDER BY a.id), '[]'::json)
                     FROM reports x JOIN agencies a ON a.id = x.agency_id
                    WHERE x.sos_incident_id = i.id AND x.id <> $2 AND x.deleted_at IS NULL) AS others
             FROM sos_incidents i WHERE i.id = $1`,
          [ex.rows[0].sos_incident_id, r.id]
        );
        sosInfo = o.rows[0] || null;
      }
    } catch (sErr) {
      // أعمدة SOS لسه ما اتعملتش (batch-17-sos-multi.sql)
      console.error(sErr.message);
    }

    let hasImage = false;
    try {
      const im = await pool.query('SELECT 1 FROM report_photos WHERE report_id = $1', [r.id]);
      hasImage = im.rows.length > 0;
    } catch {
      // جدول الصور لسه ما اتعملش (batch-11-images.sql)
    }

    let hasProof = false;
    try {
      const pr = await pool.query('SELECT 1 FROM report_resolution_photos WHERE report_id = $1', [r.id]);
      hasProof = pr.rows.length > 0;
    } catch {
      // جدول إثبات الحل لسه ما اتعملش (batch-18-resolution-proof.sql)
    }

    const subtypes = await pool.query(
      `SELECT st.title_ar FROM report_selected_subtypes rs
         JOIN agency_subtypes st ON st.id = rs.subtype_id
        WHERE rs.report_id = $1`,
      [r.id]
    );
    const history = await pool.query(
      `SELECT h.status, h.notes, h.created_at, u.full_name AS changed_by_name
         FROM report_status_history h
         LEFT JOIN users u ON u.id = h.changed_by
        WHERE h.report_id = $1 ORDER BY h.created_at`,
      [r.id]
    );
    const merged = await pool.query(
      `SELECT id, tracking_code, created_at FROM reports
        WHERE master_report_id = $1 ORDER BY created_at`,
      [r.id]
    );
    res.json({
      ...r,
      has_image: hasImage,
      has_resolution_photo: hasProof,
      first_opened_at: openedAt,
      arrived_at: arrivedAt,
      sos: sosInfo,
      subtypes: subtypes.rows.map((s) => s.title_ar),
      history: history.rows,
      merged_reports: merged.rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// ===== صورة إثبات الحل (صورة واحدة لكل بلاغ، batch-18-resolution-proof.sql) =====
const MAX_PROOF = 5 * 1024 * 1024;
const isJpegBuf = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const isPngBuf = (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

router.post('/reports/:id/resolution-photo', requireStaff, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم البلاغ غير صحيح' });
  const d = req.body && typeof req.body.data === 'string' ? req.body.data : '';
  if (d.length > Math.ceil(MAX_PROOF * 1.4)) return res.status(413).json({ error: 'حجم الصورة كبير، الحد الأقصى 5 ميجا' });
  const buf = Buffer.from(d, 'base64');
  if (!buf.length) return res.status(400).json({ error: 'ابعت صورة JPG أو PNG' });
  if (buf.length > MAX_PROOF) return res.status(413).json({ error: 'حجم الصورة كبير، الحد الأقصى 5 ميجا' });
  // نتحقق من محتوى الملف نفسه مش من النوع اللي اتبعت
  const mime = isJpegBuf(buf) ? 'image/jpeg' : isPngBuf(buf) ? 'image/png' : null;
  if (!mime) return res.status(400).json({ error: 'الملف لازم يكون صورة JPG أو PNG' });
  try {
    const r = await pool.query(
      'SELECT id FROM reports WHERE id = $1 AND agency_id = $2 AND deleted_at IS NULL',
      [req.params.id, req.staff.agency_id]
    );
    if (!r.rows[0]) return res.status(404).json({ error: 'البلاغ غير موجود' });
    await pool.query(
      `INSERT INTO report_resolution_photos (report_id, mime, size_bytes, data, created_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (report_id) DO UPDATE
         SET mime = EXCLUDED.mime, size_bytes = EXCLUDED.size_bytes, data = EXCLUDED.data,
             created_by = EXCLUDED.created_by, created_at = now()`,
      [req.params.id, mime, buf.length, buf, req.staff.id]
    );
    res.status(201).json({ ok: true, size: buf.length });
  } catch (err) {
    console.error('resolution photo upload failed:', err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// 3) تغيير حالة البلاغ
router.patch('/reports/:id/status', requireStaff, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'رقم البلاغ غير صحيح' });
  }
  const newStatus = req.body.status;
  const notes = req.body.notes ? String(req.body.notes).trim().slice(0, 1000) : null;
  const reason = req.body.rejection_reason ? String(req.body.rejection_reason).trim().slice(0, 1000) : null;

  if (!ALL_STATUSES.includes(newStatus) || newStatus === 'merged' || newStatus === 'reopened') {
    return res.status(400).json({ error: 'الحالة غير مسموحة' });
  }
  if (newStatus === 'rejected' && !reason) {
    return res.status(400).json({ error: 'سبب الرفض مطلوب' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const cur = await client.query(
      `SELECT id, tracking_code, status FROM reports
        WHERE id = $1 AND agency_id = $2 AND deleted_at IS NULL FOR UPDATE`,
      [req.params.id, req.staff.agency_id]
    );
    const rep = cur.rows[0];
    if (!rep) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'البلاغ غير موجود' });
    }

    const allowed = TRANSITIONS[rep.status] || [];
    if (!allowed.includes(newStatus)) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: 'تغيير الحالة ده غير مسموح',
        current_status: rep.status,
        allowed,
      });
    }

    // REQUIRE_RESOLUTION_PROOF=true في .env يخلّي صورة الإثبات شرط قبل "تم الحل"
    if (newStatus === 'resolved' && process.env.REQUIRE_RESOLUTION_PROOF === 'true') {
      const pr = await client.query('SELECT 1 FROM report_resolution_photos WHERE report_id = $1', [rep.id]);
      if (!pr.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'ارفع صورة إثبات الحل الأول' });
      }
    }

    await client.query(
      `UPDATE reports
          SET status = $1::varchar,
              rejection_reason = COALESCE($2::text, rejection_reason),
              resolved_at = CASE WHEN $1::varchar = 'resolved' THEN NOW() ELSE resolved_at END
        WHERE id = $3::uuid`,
      [newStatus, newStatus === 'rejected' ? reason : null, rep.id]
    );

    await client.query(
      `INSERT INTO report_status_history (report_id, status, notes, changed_by)
       VALUES ($1, $2, $3, $4)`,
      [rep.id, newStatus, newStatus === 'rejected' ? reason : notes, req.staff.id]
    );

    const body =
      newStatus === 'rejected'
        ? `بلاغ ${rep.tracking_code}: ${reason}`
        : `بلاغ ${rep.tracking_code}${notes ? ': ' + notes : ''}`;
    await notifyReport(client, rep.id, STATUS_AR[newStatus], body);

    // بدأ التعامل مع البلاغ: إشعاراته عند موظفي الجهة تتعلّم مقروءة (الإنذار يقف عند الكل)
    await client.query(
      `UPDATE notifications n SET is_read = TRUE
         FROM users u
        WHERE n.user_id = u.id AND u.role = 'agency_staff' AND u.agency_id = $2
          AND n.report_id = $1 AND n.is_read = FALSE`,
      [rep.id, req.staff.agency_id]
    );

    await client.query('COMMIT');
    res.json({ tracking_code: rep.tracking_code, status: newStatus });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  } finally {
    client.release();
  }
});

// 3-ب) الجهة وصلت لموقع الحادث (بيظهر للمواطن كمرحلة مستقلة)
router.post('/reports/:id/arrived', requireStaff, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'رقم البلاغ غير صحيح' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const cur = await client.query(
      `SELECT id, tracking_code, status FROM reports
        WHERE id = $1 AND agency_id = $2 AND deleted_at IS NULL FOR UPDATE`,
      [req.params.id, req.staff.agency_id]
    );
    const rep = cur.rows[0];
    if (!rep) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'البلاغ غير موجود' });
    }
    if (!ACTIVE.includes(rep.status)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'البلاغ ده مقفول' });
    }

    await client.query(
      'UPDATE reports SET arrived_at = COALESCE(arrived_at, now()), first_opened_at = COALESCE(first_opened_at, now()) WHERE id = $1',
      [rep.id]
    );
    // وصول الجهة = بدأت التعامل: لو لسه مستلم/قيد المراجعة بنحوّله لجاري التعامل
    let status = rep.status;
    if (['received', 'under_review', 'reopened'].includes(rep.status)) {
      await client.query("UPDATE reports SET status = 'in_progress' WHERE id = $1", [rep.id]);
      status = 'in_progress';
    }
    await client.query(
      `INSERT INTO report_status_history (report_id, status, notes, changed_by)
       VALUES ($1, $2, 'وصلت الجهة إلى موقع الحادث', $3)`,
      [rep.id, status, req.staff.id]
    );
    await notifyReport(client, rep.id, 'وصلت الجهة إلى موقعك', `بلاغ ${rep.tracking_code}`);
    // الإنذار يقف عند كل موظفي الجهة
    await client.query(
      `UPDATE notifications n SET is_read = TRUE
         FROM users u
        WHERE n.user_id = u.id AND u.role = 'agency_staff' AND u.agency_id = $2
          AND n.report_id = $1 AND n.is_read = FALSE`,
      [rep.id, req.staff.agency_id]
    );
    await client.query('COMMIT');
    res.json({ tracking_code: rep.tracking_code, status, arrived: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  } finally {
    client.release();
  }
});

// 4) دمج بلاغ مكرر في بلاغ رئيسي
router.post('/reports/:id/merge', requireStaff, async (req, res) => {
  const childId = req.params.id;
  const masterId = req.body.master_id;
  if (!UUID_RE.test(childId) || !UUID_RE.test(String(masterId))) {
    return res.status(400).json({ error: 'رقم البلاغ غير صحيح' });
  }
  if (childId === masterId) {
    return res.status(400).json({ error: 'مينفعش تدمج البلاغ في نفسه' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(
      `SELECT id, tracking_code, status, user_id, master_report_id
         FROM reports
        WHERE id = ANY($1::uuid[]) AND agency_id = $2 AND deleted_at IS NULL
        ORDER BY id FOR UPDATE`,
      [[childId, masterId], req.staff.agency_id]
    );
    if (found.rows.length !== 2) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'واحد من البلاغين مش موجود في جهتك' });
    }
    const child = found.rows.find((r) => r.id === childId);
    const master = found.rows.find((r) => r.id === masterId);

    if (!ACTIVE.includes(master.status) || master.master_report_id) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'البلاغ الرئيسي مقفول أو متدمج في بلاغ تاني' });
    }
    if (!ACTIVE.includes(child.status)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'البلاغ ده مقفول أو متدمج بالفعل' });
    }

    // البلاغات اللي كانت متدمجة في البلاغ ده تتنقل للرئيسي
    await client.query(
      'UPDATE reports SET master_report_id = $1 WHERE master_report_id = $2',
      [master.id, child.id]
    );
    await client.query(
      `UPDATE reports SET status = 'merged', master_report_id = $1 WHERE id = $2`,
      [master.id, child.id]
    );

    // صاحب البلاغ المدموج ومنضميه يبقوا متابعين للرئيسي
    await client.query(
      `INSERT INTO report_followers (report_id, user_id)
       SELECT $1::uuid, x.user_id FROM (
         SELECT user_id FROM report_followers WHERE report_id = $2::uuid
         UNION
         SELECT user_id FROM reports WHERE id = $2::uuid
       ) x
       WHERE x.user_id IS NOT NULL
         AND x.user_id IS DISTINCT FROM $3::uuid
       ON CONFLICT DO NOTHING`,
      [master.id, child.id, master.user_id]
    );

    await client.query(
      `INSERT INTO report_status_history (report_id, status, notes, changed_by)
       VALUES ($1, 'merged', $2, $3)`,
      [child.id, `تم دمج البلاغ في ${master.tracking_code}`, req.staff.id]
    );

    await notifyReport(
      client,
      child.id,
      'تم دمج بلاغك',
      `بلاغ ${child.tracking_code} اتدمج مع بلاغ ${master.tracking_code} لنفس المشكلة، وهتتابع حالته من البلاغ الرئيسي`
    );

    await recalcPriority(client, master.id);
    const out = await client.query(
      'SELECT tracking_code, reporters_count, priority_level FROM reports WHERE id = $1',
      [master.id]
    );

    await client.query('COMMIT');
    res.json({ message: 'تم دمج البلاغ', master: out.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  } finally {
    client.release();
  }
});

// 7) إحصائيات لوحة التحكم
router.get('/stats', requireStaff, async (req, res) => {
  try {
    const asked = parseInt(req.query.days, 10);
    const days = [7, 30, 90].includes(asked) ? asked : 30;
    const aid = req.staff.agency_id;

    const counts = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE created_at >= now() - make_interval(days => $2))::int AS new_cur,
         COUNT(*) FILTER (WHERE created_at <  now() - make_interval(days => $2)
                            AND created_at >= now() - make_interval(days => $2 * 2))::int AS new_prev,
         COUNT(*) FILTER (WHERE status IN ('under_review','in_progress','reopened')
                            AND created_at >= now() - make_interval(days => $2))::int AS prog_cur,
         COUNT(*) FILTER (WHERE status IN ('under_review','in_progress','reopened')
                            AND created_at <  now() - make_interval(days => $2)
                            AND created_at >= now() - make_interval(days => $2 * 2))::int AS prog_prev,
         COUNT(*) FILTER (WHERE status IN ('resolved','closed')
                            AND created_at >= now() - make_interval(days => $2))::int AS done_cur,
         COUNT(*) FILTER (WHERE status IN ('resolved','closed')
                            AND created_at <  now() - make_interval(days => $2)
                            AND created_at >= now() - make_interval(days => $2 * 2))::int AS done_prev
         FROM reports
        WHERE agency_id = $1 AND deleted_at IS NULL AND status <> 'merged'`,
      [aid, days]
    );

    let rating = { avg: null, prev: null, count: 0 };
    try {
      const r = await pool.query(
        `SELECT AVG(f.rating) FILTER (WHERE f.created_at >= now() - make_interval(days => $2))::float AS cur,
                AVG(f.rating) FILTER (WHERE f.created_at <  now() - make_interval(days => $2)
                                        AND f.created_at >= now() - make_interval(days => $2 * 2))::float AS prev,
                COUNT(*)::int AS n
           FROM report_feedback f JOIN reports r ON r.id = f.report_id
          WHERE r.agency_id = $1`,
        [aid, days]
      );
      rating = { avg: r.rows[0].cur, prev: r.rows[0].prev, count: r.rows[0].n };
    } catch {
      // جدول التقييمات مش موجود لسه
    }

    const daily = await pool.query(
      `SELECT to_char(d::date, 'YYYY-MM-DD') AS day, COALESCE(c.n, 0)::int AS n
         FROM generate_series((now() - make_interval(days => $2 - 1))::date, now()::date, interval '1 day') d
         LEFT JOIN (SELECT created_at::date AS day, COUNT(*) AS n
                      FROM reports
                     WHERE agency_id = $1 AND deleted_at IS NULL
                       AND created_at >= (now() - make_interval(days => $2 - 1))::date
                     GROUP BY 1) c ON c.day = d::date
        ORDER BY d`,
      [aid, days]
    );

    const types = await pool.query(
      `SELECT COALESCE(st.title_ar, 'غير محدد') AS name, COUNT(DISTINCT r.id)::int AS n
         FROM reports r
         LEFT JOIN report_selected_subtypes rs ON rs.report_id = r.id
         LEFT JOIN agency_subtypes st ON st.id = rs.subtype_id
        WHERE r.agency_id = $1 AND r.deleted_at IS NULL AND r.status <> 'merged'
          AND r.created_at >= now() - make_interval(days => $2)
        GROUP BY 1 ORDER BY n DESC`,
      [aid, days]
    );

    const hotspots = await pool.query(
      `SELECT tracking_code, latitude, longitude, priority_level
         FROM reports
        WHERE agency_id = $1 AND deleted_at IS NULL AND status <> 'merged'
          AND created_at >= now() - make_interval(days => $2)
        ORDER BY created_at DESC LIMIT 15`,
      [aid, days]
    );

    const recent = await pool.query(
      `SELECT r.id, r.tracking_code, r.status, r.priority_level, r.address_text, r.created_at,
              COALESCE((SELECT json_agg(st.title_ar)
                          FROM report_selected_subtypes rs
                          JOIN agency_subtypes st ON st.id = rs.subtype_id
                         WHERE rs.report_id = r.id), '[]') AS subtypes
         FROM reports r
        WHERE r.agency_id = $1 AND r.deleted_at IS NULL AND r.status <> 'merged'
        ORDER BY r.created_at DESC LIMIT 5`,
      [aid]
    );

    const cnt = (extra, params) =>
      `SELECT COUNT(*) FILTER (WHERE status <> 'merged')::int AS total,
              COUNT(*) FILTER (WHERE status IN ('received','under_review','reopened'))::int AS pending,
              COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress,
              COUNT(*) FILTER (WHERE status IN ('resolved','closed'))::int AS resolved
         FROM reports WHERE agency_id = $1 AND deleted_at IS NULL ${extra}`;
    const overall = await pool.query(cnt('', 1), [aid]);
    const windowed = await pool.query(cnt(`AND created_at >= now() - make_interval(days => $2)`, 2), [aid, days]);

    const c = counts.rows[0];
    res.json({
      days,
      totals: {
        new: { value: c.new_cur, prev: c.new_prev },
        in_progress: { value: c.prog_cur, prev: c.prog_prev },
        resolved: { value: c.done_cur, prev: c.done_prev },
      },
      overall: overall.rows[0],
      window: windowed.rows[0],
      rating,
      daily: daily.rows,
      types: types.rows,
      hotspots: hotspots.rows,
      recent: recent.rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

module.exports = router;