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

const fail = (res, err) => {
  console.error(err);
  res.status(500).json({ error: 'خطأ في السيرفر' });
};

// حالة الحساب الفعلية (لو العمود فاضي نحسبها من is_active)
const STATUS_SQL = `COALESCE(u.account_status, CASE WHEN u.is_active THEN 'approved' ELSE 'pending' END)`;

/* ============================================================
   حسابات الجهات
   ============================================================ */

// كل حسابات الجهات (الحالة + تاريخ التسجيل + الجهة)
router.get('/staff', guard, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT u.id, u.full_name, u.phone, u.email, u.is_active, u.agency_id,
              a.name_ar AS agency_name,
              ${STATUS_SQL} AS account_status,
              u.created_at, u.status_changed_at
         FROM users u LEFT JOIN agencies a ON a.id = u.agency_id
        WHERE u.role = 'agency_staff' AND u.deleted_at IS NULL
        ORDER BY u.agency_id NULLS LAST, u.created_at, u.full_name`
    );
    res.json(r.rows);
  } catch (err) {
    fail(res, err);
  }
});

// تفاصيل حساب جهة
router.get('/staff/:id', guard, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم المستخدم غير صحيح' });
  try {
    const r = await pool.query(
      `SELECT u.id, u.full_name, u.phone, u.email, u.is_active, u.agency_id,
              a.name_ar AS agency_name, a.agency_code, a.hotline,
              ${STATUS_SQL} AS account_status,
              u.created_at, u.status_changed_at,
              cb.full_name AS status_changed_by_name,
              (SELECT COUNT(*)::int FROM report_status_history h WHERE h.changed_by = u.id) AS handled_updates,
              (SELECT COUNT(*)::int FROM reports rp WHERE rp.agency_id = u.agency_id AND rp.deleted_at IS NULL) AS agency_reports,
              (SELECT COUNT(*)::int FROM contact_messages m WHERE m.user_id::text = u.id::text) AS messages_count
         FROM users u
         LEFT JOIN agencies a ON a.id = u.agency_id
         LEFT JOIN users cb ON cb.id = u.status_changed_by
        WHERE u.id = $1 AND u.role = 'agency_staff' AND u.deleted_at IS NULL`,
      [req.params.id]
    );
    if (!r.rows[0]) return res.status(404).json({ error: 'الحساب غير موجود' });
    res.json(r.rows[0]);
  } catch (err) {
    fail(res, err);
  }
});

// قبول / رفض / إيقاف / إعادة تفعيل (التحويلات المسموحة بس)
const ACTIONS = {
  approve: { from: ['pending', 'rejected'], to: 'approved' },
  reject: { from: ['pending'], to: 'rejected' },
  suspend: { from: ['approved'], to: 'suspended' },
  reactivate: { from: ['suspended'], to: 'approved' },
};

router.post('/staff/:id/status', guard, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم المستخدم غير صحيح' });
  const act = ACTIONS[req.body?.action];
  if (!act) return res.status(400).json({ error: 'الإجراء غير صحيح' });
  try {
    // is_active بيتزامن مع الحالة: بس الـ approved يقدر يدخل ويستخدم صلاحيات الجهة
    const r = await pool.query(
      `UPDATE users u
          SET account_status = $1::text,
              is_active = ($1::text = 'approved'),
              status_changed_at = now(),
              status_changed_by = $2::uuid
        WHERE u.id = $3 AND u.role = 'agency_staff' AND u.deleted_at IS NULL
          AND ${STATUS_SQL} = ANY($4::text[])
        RETURNING u.id, u.account_status, u.is_active, u.status_changed_at`,
      [act.to, req.user.id, req.params.id, act.from]
    );
    if (!r.rows[0]) {
      const ex = await pool.query(
        `SELECT 1 FROM users WHERE id = $1 AND role = 'agency_staff' AND deleted_at IS NULL`,
        [req.params.id]
      );
      if (!ex.rows[0]) return res.status(404).json({ error: 'الحساب غير موجود' });
      return res.status(409).json({ error: 'الإجراء ده مش متاح لحالة الحساب الحالية، حدّثي الصفحة' });
    }
    res.json(r.rows[0]);
  } catch (err) {
    fail(res, err);
  }
});

// (قديم، متحفظ عليه) تفعيل / إيقاف موظف — بيحدّث الحالة الجديدة كمان
router.post('/staff/:id/active', guard, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم المستخدم غير صحيح' });
  if (typeof req.body.active !== 'boolean') return res.status(400).json({ error: 'القيمة غير صحيحة' });
  try {
    const r = await pool.query(
      `UPDATE users u
          SET account_status = CASE
                WHEN $1::boolean THEN 'approved'
                WHEN ${STATUS_SQL} = 'approved' THEN 'suspended'
                ELSE ${STATUS_SQL} END,
              is_active = $1::boolean,
              status_changed_at = now(),
              status_changed_by = $3::uuid
        WHERE u.id = $2 AND u.role = 'agency_staff' AND u.deleted_at IS NULL
        RETURNING u.id, u.is_active, u.account_status`,
      [req.body.active, req.params.id, req.user.id]
    );
    if (!r.rows[0]) return res.status(404).json({ error: 'الموظف غير موجود' });
    res.json(r.rows[0]);
  } catch (err) {
    fail(res, err);
  }
});

// حذف حساب جهة (حذف ناعم: بيتشال من القوائم والدخول نهائيًا من الواجهة،
// لكن الصف بيفضل في الداتابيز عشان البلاغات وسجل الحالات والرسائل المرتبطة بيه ما تتأثرش)
router.delete('/staff/:id', guard, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم المستخدم غير صحيح' });
  try {
    const r = await pool.query(
      `UPDATE users SET deleted_at = now(), is_active = FALSE,
              status_changed_at = now(), status_changed_by = $2::uuid
        WHERE id = $1 AND role = 'agency_staff' AND deleted_at IS NULL RETURNING id`,
      [req.params.id, req.user.id]
    );
    if (!r.rows[0]) return res.status(404).json({ error: 'الموظف غير موجود' });
    res.json({ deleted: true });
  } catch (err) {
    fail(res, err);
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
    fail(res, err);
  }
});

// الخريطة الحرارية المجمّعة: نقاط كل جهة منفصلة (الواجهة بتلوّن كل جهة بلون)
router.get('/heatmap', guard, async (req, res) => {
  try {
    const asked = parseInt(req.query.days, 10);
    const days = [7, 30, 90, 365].includes(asked) ? asked : 30;
    const ag = await pool.query('SELECT id, name_ar FROM agencies ORDER BY id');
    const pts = await pool.query(
      `SELECT agency_id, latitude::float AS lat, longitude::float AS lng,
              (CASE priority_level WHEN 'critical' THEN 1 WHEN 'high' THEN 0.8 WHEN 'medium' THEN 0.6 ELSE 0.4 END)::float AS w
         FROM reports
        WHERE deleted_at IS NULL AND status NOT IN ('merged', 'rejected')
          AND latitude IS NOT NULL AND longitude IS NOT NULL
          AND created_at >= now() - make_interval(days => $1)
        ORDER BY created_at DESC
        LIMIT 20000`,
      [days]
    );
    const by = new Map(ag.rows.map((a) => [a.id, []]));
    for (const p of pts.rows) if (by.has(p.agency_id)) by.get(p.agency_id).push([p.lat, p.lng, p.w]);
    res.json({
      days,
      agencies: ag.rows.map((a) => ({ id: a.id, name_ar: a.name_ar, total: by.get(a.id).length, points: by.get(a.id) })),
    });
  } catch (err) {
    fail(res, err);
  }
});

/* ============================================================
   رسائل التواصل والدعم (مواطنين / جهات)
   ============================================================ */

// مين صاحب الرسالة: حسابه لو معاه user_id، أو (للزائر) حساب بنفس الإيميل/الموبايل.
// الجهة = حساب agency_staff، وأي حاجة تانية بتتعامل كمواطن.
const SENDER_JOIN = `
  LEFT JOIN LATERAL (
    SELECT s.id, s.role, s.agency_id, s.full_name AS account_name
      FROM users s
     WHERE (m.user_id IS NOT NULL AND s.id::text = m.user_id::text)
        OR (m.user_id IS NULL AND s.deleted_at IS NULL AND (
              (COALESCE(m.email, '') <> '' AND lower(s.email) = lower(m.email))
           OR (length(regexp_replace(COALESCE(m.phone, ''), '\\D', '', 'g')) >= 10
               AND s.phone = '+20' || right(regexp_replace(m.phone, '\\D', '', 'g'), 10))
        ))
     ORDER BY (m.user_id IS NOT NULL AND s.id::text = m.user_id::text) DESC
     LIMIT 1
  ) su ON TRUE
  LEFT JOIN agencies sa ON sa.id = su.agency_id`;
const AUDIENCE_SQL = `(CASE WHEN su.role = 'agency_staff' THEN 'authority' ELSE 'citizen' END)`;

const MSG_COLS = `m.id, m.type, m.full_name, m.phone, m.email, m.subject, m.message, m.status, m.created_at,
  (m.user_id IS NOT NULL) AS has_account,
  ${AUDIENCE_SQL} AS audience,
  COALESCE(su.account_name, m.full_name) AS sender_name,
  sa.name_ar AS agency_name,
  (m.admin_read_at IS NOT NULL) AS is_read,
  m.admin_read_at,
  (SELECT COUNT(*)::int FROM contact_message_replies x WHERE x.message_id = m.id) AS replies_count,
  (SELECT MAX(x.created_at) FROM contact_message_replies x WHERE x.message_id = m.id) AS last_reply_at`;

// العدّادات (للتابات)
router.get('/messages/summary', guard, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT ${AUDIENCE_SQL} AS audience,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE m.admin_read_at IS NULL)::int AS unread,
              COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM contact_message_replies x WHERE x.message_id = m.id))::int AS unanswered
         FROM contact_messages m ${SENDER_JOIN}
        GROUP BY 1`
    );
    const out = {
      citizen: { total: 0, unread: 0, unanswered: 0 },
      authority: { total: 0, unread: 0, unanswered: 0 },
    };
    r.rows.forEach((row) => { out[row.audience] = { total: row.total, unread: row.unread, unanswered: row.unanswered }; });
    res.json(out);
  } catch (err) {
    fail(res, err);
  }
});

// قايمة الرسائل (?audience=citizen|authority — من غيرها بترجع الاتنين)
router.get('/messages', guard, async (req, res) => {
  try {
    const aud = ['citizen', 'authority'].includes(req.query.audience) ? req.query.audience : null;
    const r = await pool.query(
      `SELECT ${MSG_COLS}
         FROM contact_messages m ${SENDER_JOIN}
        ${aud ? `WHERE ${AUDIENCE_SQL} = '${aud}'` : ''}
        ORDER BY (m.admin_read_at IS NULL) DESC, m.created_at DESC LIMIT 200`
    );
    res.json(r.rows);
  } catch (err) {
    fail(res, err);
  }
});

// المحادثة الكاملة: الرسالة المفتوحة + كل رسائل نفس المرسل وردودها (لو عنده حساب)
router.get('/messages/:id', guard, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم الرسالة غير صحيح' });
  try {
    const m = await pool.query(
      `SELECT ${MSG_COLS}, m.user_id::text AS sender_user_id
         FROM contact_messages m ${SENDER_JOIN}
        WHERE m.id = $1`,
      [req.params.id]
    );
    const msg = m.rows[0];
    if (!msg) return res.status(404).json({ error: 'الرسالة غير موجودة' });

    const msgs = await pool.query(
      `SELECT id, type, subject, message, status, created_at
         FROM contact_messages
        WHERE id = $1 OR ($2::text IS NOT NULL AND user_id::text = $2::text)
        ORDER BY created_at ASC LIMIT 100`,
      [msg.id, msg.sender_user_id]
    );
    const ids = msgs.rows.map((x) => x.id);
    const reps = await pool.query(
      `SELECT x.id, x.message_id, x.body, x.created_at, u.full_name AS admin_name
         FROM contact_message_replies x
         LEFT JOIN users u ON u.id = x.sender_id
        WHERE x.message_id = ANY($1::uuid[]) ORDER BY x.created_at ASC`,
      [ids]
    );
    delete msg.sender_user_id;
    res.json({
      ...msg,
      replies: reps.rows.filter((x) => x.message_id === msg.id), // متوافق مع الشكل القديم
      thread: msgs.rows.map((x) => ({ ...x, replies: reps.rows.filter((y) => y.message_id === x.id) })),
    });
  } catch (err) {
    fail(res, err);
  }
});

// الأدمن فتح الرسالة: تتعلّم مقروءة + إشعاراتها عند الأدمن دي تتعلّم مقروءة
router.post('/messages/:id/read', guard, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم الرسالة غير صحيح' });
  try {
    await pool.query(
      `UPDATE contact_messages SET admin_read_at = COALESCE(admin_read_at, now()) WHERE id = $1`,
      [req.params.id]
    );
    await pool.query(
      `UPDATE notifications SET is_read = TRUE
        WHERE user_id = $1 AND contact_message_id = $2::uuid AND is_read = FALSE`,
      [req.user.id, req.params.id]
    );
    res.json({ ok: true });
  } catch (err) {
    fail(res, err);
  }
});

// رد الأدمن على رسالة: بيتحفظ + إشعار لصاحب الرسالة (مواطن أو جهة، لو عنده حساب)
router.post('/messages/:id/reply', guard, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم الرسالة غير صحيح' });
  const body = String(req.body?.body || '').trim();
  if (body.length < 2) return res.status(400).json({ error: 'اكتب الرد أولًا' });
  if (body.length > 3000) return res.status(400).json({ error: 'الرد طويل جدًا (3000 حرف كحد أقصى)' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const m = await client.query(
      'SELECT id, user_id::text AS user_id FROM contact_messages WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );
    const msg = m.rows[0];
    if (!msg) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'الرسالة غير موجودة' });
    }

    const ins = await client.query(
      `INSERT INTO contact_message_replies (message_id, sender_role, sender_id, body)
       VALUES ($1, 'admin', $2, $3) RETURNING id, body, created_at`,
      [msg.id, req.user.id, body]
    );
    await client.query(
      `UPDATE contact_messages SET status = 'done', admin_read_at = COALESCE(admin_read_at, now()) WHERE id = $1`,
      [msg.id]
    );

    let notified = false;
    if (msg.user_id) {
      const preview = body.length > 120 ? body.slice(0, 120) + '...' : body;
      const n = await client.query(
        `INSERT INTO notifications (user_id, report_id, contact_message_id, link_url, title_ar, body_ar)
         SELECT u.id, NULL::uuid, $2::uuid, $3::text, 'رد جديد من الدعم الفني', $4::text
           FROM users u
          WHERE u.id::text = $1::text AND u.deleted_at IS NULL`,
        [msg.user_id, msg.id, `/support?msg=${msg.id}`, preview]
      );
      notified = n.rowCount > 0;
    }

    await client.query('COMMIT');
    res.status(201).json({ reply: ins.rows[0], notified });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    fail(res, err);
  } finally {
    client.release();
  }
});

router.post('/messages/:id/done', guard, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم الرسالة غير صحيح' });
  try {
    await pool.query(
      `UPDATE contact_messages SET status = 'done', admin_read_at = COALESCE(admin_read_at, now()) WHERE id = $1`,
      [req.params.id]
    );
    res.json({ status: 'done' });
  } catch (err) {
    fail(res, err);
  }
});

module.exports = router;
