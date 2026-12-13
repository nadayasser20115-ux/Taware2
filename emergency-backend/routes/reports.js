const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const requireAuth = require('../middleware/requireAuth');
const { recalcPriority } = require('../priority');
const { isInEgypt, EGYPT_OUT_MSG } = require('../egypt');
const { clientIp } = require('../middleware/rateLimit');

const router = express.Router();

const CLOSED = ['resolved', 'closed', 'merged', 'rejected'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// رقم موبايل مصري (01[0/1/2/5] + 8 أرقام) — بيقبل +20 و0020 ومسافات، وبيرجّعه بصيغة 01xxxxxxxxx
function normalizeEgyptMobile(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('0020')) d = `0${d.slice(4)}`;
  else if (d.startsWith('20') && d.length === 12) d = `0${d.slice(2)}`;
  return /^01[0125]\d{8}$/.test(d) ? d : null;
}

function validCoords(lat, lng) {
  return (
    Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
  );
}

// تسجيل دخول اختياري: لو معاه token صحيح بنربط البلاغ بصاحبه، لو لأ بيتعامل كزائر
function optionalAuth(req, res, next) {
  const header = req.headers.authorization || '';
  req.user = null;
  if (header.startsWith('Bearer ')) {
    try {
      req.user = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    } catch {
      req.user = null;
    }
  }
  next();
}

// حد بسيط لبلاغات SOS من الزوار (حماية من الإزعاج): 8 بلاغات كل 10 دقايق للـ IP
const SOS_WINDOW_MS = 10 * 60 * 1000;
const SOS_MAX = 8;
const sosHits = new Map();
function guestSosLimit(req, res, next) {
  if (req.user) return next();
  const ip = clientIp(req);
  const now = Date.now();
  const hits = (sosHits.get(ip) || []).filter((t) => now - t < SOS_WINDOW_MS);
  if (hits.length >= SOS_MAX) {
    return res.status(429).json({ error: 'تم إرسال بلاغات كتيرة من نفس الجهاز، حاول بعد شوية أو اتصل بالرقم المباشر' });
  }
  hits.push(now);
  sosHits.set(ip, hits);
  next();
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, hits] of sosHits) {
    const fresh = hits.filter((t) => now - t < SOS_WINDOW_MS);
    if (fresh.length) sosHits.set(ip, fresh); else sosHits.delete(ip);
  }
}, SOS_WINDOW_MS).unref();

// 1) هل في بلاغات مكررة قريبة؟
router.post('/check-duplicates', requireAuth, async (req, res) => {
  try {
    const agencyId = Number(req.body.agency_id);
    const lat = Number(req.body.latitude);
    const lng = Number(req.body.longitude);
    if (!Number.isInteger(agencyId) || !validCoords(lat, lng)) {
      return res.status(400).json({ error: 'بيانات الجهة أو الموقع غير صحيحة' });
    }
    if (!isInEgypt(lat, lng)) return res.status(400).json({ error: EGYPT_OUT_MSG });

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

// إنشاء بلاغ (مشترك بين البلاغ العادي وSOS)
// forceSos = true  -> مسار SOS: ممكن يكون زائر من غير حساب (req.user = null)
async function createReport(req, res, forceSos) {
  const userId = req.user ? req.user.id : null;
  const client = await pool.connect();
  try {
    const b = req.body || {};
    const agencyId = Number(b.agency_id);
    const lat = Number(b.latitude);
    const lng = Number(b.longitude);
    const subtypeIds = Array.isArray(b.subtype_ids) ? b.subtype_ids.map(Number) : [];
    const isUnknown = !!b.is_unknown_subtype;
    const isSos = forceSos || !!b.is_sos;
    const idemKey = b.idempotency_key ? String(b.idempotency_key).slice(0, 100) : null;
    const description = b.description ? String(b.description).trim().slice(0, 2000) : null;
    const addressText = b.address_text ? String(b.address_text).trim().slice(0, 500) : null;

    if (!Number.isInteger(agencyId) || !validCoords(lat, lng)) {
      return res.status(400).json({ error: 'بيانات الجهة أو الموقع غير صحيحة' });
    }
    if (!isInEgypt(lat, lng)) {
      return res.status(400).json({ error: EGYPT_OUT_MSG });
    }

    // بيانات التواصل للزائر (SOS بدون حساب) — اختيارية
    let guestName = null;
    let guestPhone = null;
    if (isSos) {
      // SOS: رقم الموبايل إجباري (للمسجّل والزائر) عشان الجهة تتواصل
      guestPhone = normalizeEgyptMobile(b.guest_phone ?? b.phone);
      if (!guestPhone) {
        return res.status(400).json({ error: 'رقم الموبايل مطلوب وبصيغة مصرية صحيحة (مثال: 01012345678)' });
      }
      if (!userId) guestName = b.guest_name ? String(b.guest_name).trim().slice(0, 100) : null;
    } else if (!userId) {
      guestName = b.guest_name ? String(b.guest_name).trim().slice(0, 100) : null;
      guestPhone = b.guest_phone ? String(b.guest_phone).trim().slice(0, 30) : null;
      if (guestPhone && !/^\+?[0-9\s\-]{7,20}$/.test(guestPhone)) {
        return res.status(400).json({ error: 'رقم الموبايل غير صحيح' });
      }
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
           FROM reports WHERE idempotency_key = $1 AND user_id IS NOT DISTINCT FROM $2::uuid`,
        [idemKey, userId]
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
          latitude, longitude, is_unknown_subtype, is_sos, idempotency_key,
          guest_name, guest_phone)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id, tracking_code`,
      [userId, agencyId, b.governorate_id || null, description, addressText,
       lat, lng, isUnknown, isSos, idemKey, guestName, guestPhone]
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
      [report.id, userId]
    );

    await recalcPriority(client, report.id);

    // إشعار لكل موظف معتمد في الجهة: بلاغ جديد (أو SOS عاجل). فشله ما يمنعش حفظ البلاغ.
    await client.query('SAVEPOINT notify_agency');
    try {
      const where = addressText ? ` — ${String(addressText).slice(0, 80)}` : '';
      await client.query(
        `INSERT INTO notifications (user_id, report_id, link_url, title_ar, body_ar)
         SELECT u.id, $1::uuid, $2::text, $3::text, $4::text
           FROM users u
          WHERE u.role = 'agency_staff' AND u.agency_id = $5
            AND u.is_active = TRUE AND u.deleted_at IS NULL`,
        [
          report.id,
          `/staff/reports?open=${report.id}`,
          isSos ? 'بلاغ SOS عاجل' : 'بلاغ جديد',
          `بلاغ ${report.tracking_code}${where}`,
          agencyId,
        ]
      );
      await client.query('RELEASE SAVEPOINT notify_agency');
    } catch (nErr) {
      await client.query('ROLLBACK TO SAVEPOINT notify_agency');
      console.error('agency notification failed:', nErr.message);
    }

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
}

// 2) إرسال بلاغ عادي — لازم تسجيل دخول (متحقق منه في السيرفر)
router.post('/', requireAuth, (req, res) => createReport(req, res, false));

// 2-ب) إرسال SOS — مفتوح للزوار من غير حساب، ولو معاه token بيتربط بحسابه
router.post('/sos', optionalAuth, guestSosLimit, (req, res) => createReport(req, res, true));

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

    let hasProof = false;
    try {
      const pr = await pool.query('SELECT 1 FROM report_resolution_photos WHERE report_id = $1', [r.id]);
      hasProof = pr.rows.length > 0;
    } catch {
      // جدول إثبات الحل لسه ما اتعملش (batch-18-resolution-proof.sql)
    }

    delete r.user_id;
    res.json({ ...r, has_resolution_photo: hasProof, subtypes: subtypes.rows.map((s) => s.title_ar), history: history.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// ===== صورة البلاغ (صورة واحدة لكل بلاغ، بتتخزن في الداتابيز) =====
const MAX_IMAGE = 5 * 1024 * 1024;
const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const isPng = (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

const rawImage = (req, res, next) =>
  express.raw({ type: ['image/jpeg', 'image/png'], limit: '6mb' })(req, res, (err) => {
    if (err) {
      return res.status(err.status === 413 ? 413 : 400).json({
        error: err.status === 413 ? 'حجم الصورة كبير، الحد الأقصى 5 ميجا' : 'ملف الصورة غير صالح',
      });
    }
    next();
  });

// رفع صورة للبلاغ (صاحب البلاغ بس، وخلال ساعتين من إرساله)
router.post('/:id/image', requireAuth, rawImage, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم البلاغ غير صحيح' });
  // الصورة بتيجي JSON فيه base64 (الأضمن مع البروكسيات)، أو ملف خام image/jpeg | image/png
  let buf = req.body;
  if (!Buffer.isBuffer(buf) && buf && typeof buf.data === 'string') {
    if (buf.data.length > Math.ceil(MAX_IMAGE * 1.4)) return res.status(413).json({ error: 'حجم الصورة كبير، الحد الأقصى 5 ميجا' });
    buf = Buffer.from(buf.data, 'base64');
  }
  if (!Buffer.isBuffer(buf) || buf.length === 0) return res.status(400).json({ error: 'ابعت صورة JPG أو PNG' });
  if (buf.length > MAX_IMAGE) return res.status(413).json({ error: 'حجم الصورة كبير، الحد الأقصى 5 ميجا' });
  // نتحقق من محتوى الملف نفسه مش من النوع اللي اتبعت بس
  const mime = isJpeg(buf) ? 'image/jpeg' : isPng(buf) ? 'image/png' : null;
  if (!mime) return res.status(400).json({ error: 'الملف لازم يكون صورة JPG أو PNG' });
  try {
    const r = await pool.query(
      `SELECT user_id, created_at FROM reports WHERE id = $1 AND deleted_at IS NULL`,
      [req.params.id]
    );
    const rep = r.rows[0];
    if (!rep) return res.status(404).json({ error: 'البلاغ غير موجود' });
    if (rep.user_id !== req.user.id) return res.status(403).json({ error: 'رفع الصورة لصاحب البلاغ فقط' });
    if (Date.now() - new Date(rep.created_at).getTime() > 2 * 60 * 60 * 1000) {
      return res.status(400).json({ error: 'انتهت مهلة إضافة صورة للبلاغ ده' });
    }
    await pool.query(
      `INSERT INTO report_photos (report_id, mime, size_bytes, data, created_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (report_id) DO UPDATE
         SET mime = EXCLUDED.mime, size_bytes = EXCLUDED.size_bytes, data = EXCLUDED.data,
             created_by = EXCLUDED.created_by, created_at = now()`,
      [req.params.id, mime, buf.length, buf, req.user.id]
    );
    res.status(201).json({ ok: true, size: buf.length });
  } catch (err) {
    console.error('report image upload failed:', err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// عرض صورة البلاغ: صاحب البلاغ، أو منضم له، أو موظف معتمد في نفس الجهة، أو الإدارة
router.get('/:id/image', requireAuth, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم البلاغ غير صحيح' });
  try {
    const r = await pool.query(
      `SELECT user_id, agency_id FROM reports WHERE id = $1 AND deleted_at IS NULL`,
      [req.params.id]
    );
    const rep = r.rows[0];
    if (!rep) return res.status(404).json({ error: 'البلاغ غير موجود' });

    let allowed = rep.user_id === req.user.id;
    if (!allowed) {
      const u = await pool.query(
        'SELECT role, agency_id, is_active FROM users WHERE id = $1 AND deleted_at IS NULL',
        [req.user.id]
      );
      const x = u.rows[0];
      if (x && x.is_active) {
        allowed = x.role === 'admin' || (x.role === 'agency_staff' && x.agency_id === rep.agency_id);
      }
    }
    if (!allowed) {
      const f = await pool.query('SELECT 1 FROM report_followers WHERE report_id = $1 AND user_id = $2', [req.params.id, req.user.id]);
      allowed = f.rows.length > 0;
    }
    if (!allowed) return res.status(403).json({ error: 'مش مسموح لك تشوف الصورة دي' });

    const img = await pool.query('SELECT mime, data FROM report_photos WHERE report_id = $1', [req.params.id]);
    if (!img.rows[0]) return res.status(404).json({ error: 'مفيش صورة للبلاغ ده' });
    res.set({
      'Content-Type': img.rows[0].mime,
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(img.rows[0].data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// عرض صورة إثبات الحل: نفس صلاحيات صورة البلاغ (صاحبه، منضم، موظف نفس الجهة، الإدارة)
router.get('/:id/resolution-image', requireAuth, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'رقم البلاغ غير صحيح' });
  try {
    const r = await pool.query(
      `SELECT user_id, agency_id FROM reports WHERE id = $1 AND deleted_at IS NULL`,
      [req.params.id]
    );
    const rep = r.rows[0];
    if (!rep) return res.status(404).json({ error: 'البلاغ غير موجود' });

    let allowed = rep.user_id === req.user.id;
    if (!allowed) {
      const u = await pool.query(
        'SELECT role, agency_id, is_active FROM users WHERE id = $1 AND deleted_at IS NULL',
        [req.user.id]
      );
      const x = u.rows[0];
      if (x && x.is_active) {
        allowed = x.role === 'admin' || (x.role === 'agency_staff' && x.agency_id === rep.agency_id);
      }
    }
    if (!allowed) {
      const f = await pool.query('SELECT 1 FROM report_followers WHERE report_id = $1 AND user_id = $2', [req.params.id, req.user.id]);
      allowed = f.rows.length > 0;
    }
    if (!allowed) return res.status(403).json({ error: 'مش مسموح لك تشوف الصورة دي' });

    const img = await pool.query('SELECT mime, data FROM report_resolution_photos WHERE report_id = $1', [req.params.id]);
    if (!img.rows[0]) return res.status(404).json({ error: 'مفيش صورة إثبات لحل البلاغ ده' });
    res.set({
      'Content-Type': img.rows[0].mime,
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(img.rows[0].data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

module.exports = router;