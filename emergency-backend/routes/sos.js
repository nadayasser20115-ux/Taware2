const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { recalcPriority } = require('../priority');
const { isInEgypt, EGYPT_OUT_MSG } = require('../egypt');

const router = express.Router();

/* ============================================================
   قواعد التوزيع (السيرفر هو المرجع)
   ============================================================ */
const PRIMARY = {
  ambulance: { key: 'medical', ar: 'إسعاف' },
  fire: { key: 'fire', ar: 'مطافي' },
  police: { key: 'police', ar: 'شرطة' },
};
const YN = ['yes', 'no', 'unknown'];
const YN_AR = { yes: 'نعم', no: 'لا', unknown: 'لا أعرف' };
const HAZARDS = {
  gas_leak: 'تسرب غاز',
  fuel_leak: 'تسرب بنزين أو وقود',
  electrical: 'خطر كهربائي أو أسلاك مكشوفة',
  flammable: 'مواد قابلة للاشتعال',
  threat: 'تهديد أو اعتداء',
  road: 'إعاقة الطريق أو خطر مروري',
  none: 'لا يوجد خطر إضافي',
  unknown: 'لا أعرف',
};

// نوع الجهة من اسمها (نفس منطق الواجهة في agencyMeta.js: أول تطابق بالترتيب)
const AGENCY_KEYS = [
  ['medical', /اسعاف|طبي/],
  ['gas', /غاز/],
  ['electricity', /كهرب/],
  ['water', /مياه|ماء/],
  ['traffic', /مرور/],
  ['police', /شرط/],
  ['fire', /مطاف|حريق|اطفاء/],
  ['council', /مجلس|مدين/],
];
const keyOfAgency = (name) => {
  const n = String(name || '').replace(/[أإآ]/g, 'ا');
  const m = AGENCY_KEYS.find(([, re]) => re.test(n));
  return m ? m[0] : null;
};

// الجهات المطلوبة حسب النوع الأساسي والإجابات
function dispatchKeys({ primary, injured, fire, hazards }) {
  const keys = new Set([PRIMARY[primary].key]);
  if (injured === 'yes') keys.add('medical'); // مصابون أو حالة طبية ← الإسعاف
  if (fire === 'yes') keys.add('fire'); // حريق أو دخان أو خطر اشتعال ← المطافي
  const h = new Set(hazards);
  if (h.has('gas_leak')) keys.add('gas'); // تسرب غاز ← طوارئ الغاز
  if (h.has('fuel_leak') || h.has('flammable')) keys.add('fire'); // وقود/مواد قابلة للاشتعال ← المطافي
  if (h.has('electrical')) keys.add('electricity'); // خطر كهربائي ← طوارئ الكهرباء
  if (h.has('threat')) keys.add('police'); // تهديد أو اعتداء ← الشرطة
  if (h.has('road')) keys.add('traffic'); // إعاقة الطريق ← المرور
  return [...keys];
}

/* ============================================================
   أدوات مساعدة
   ============================================================ */
const CLOSED = ['resolved', 'closed', 'merged', 'rejected'];

function normalizeEgyptMobile(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('0020')) d = `0${d.slice(4)}`;
  else if (d.startsWith('20') && d.length === 12) d = `0${d.slice(2)}`;
  return /^01[0125]\d{8}$/.test(d) ? d : null;
}

function optionalAuth(req, res, next) {
  const header = req.headers.authorization || '';
  req.user = null;
  if (header.startsWith('Bearer ')) {
    try { req.user = jwt.verify(header.slice(7), process.env.JWT_SECRET); } catch { req.user = null; }
  }
  next();
}

// حد بسيط لكل IP (حماية من الإزعاج وتخمين أرقام الموبايل)
function makeLimiter(max, windowMs, message, skipLoggedIn) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) {
      const fresh = v.filter((t) => now - t < windowMs);
      if (fresh.length) hits.set(k, fresh); else hits.delete(k);
    }
  }, windowMs).unref();
  return (req, res, next) => {
    if (skipLoggedIn && req.user) return next();
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || 'unknown';
    const now = Date.now();
    const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) return res.status(429).json({ error: message });
    list.push(now);
    hits.set(ip, list);
    next();
  };
}
const createLimit = makeLimiter(8, 10 * 60 * 1000, 'تم إرسال بلاغات كتيرة من نفس الجهاز، حاول بعد شوية أو اتصل بالرقم المباشر', true);
const lookupLimit = makeLimiter(30, 10 * 60 * 1000, 'محاولات كتيرة، حاول بعد شوية', false);

// مرحلة كل جهة (بنقول "تم تأكيد الاستلام" بس لما الجهة تفتح البلاغ فعلاً)
function stageOf(r) {
  if (r.status === 'resolved' || r.status === 'closed') return 'done';
  if (r.status === 'rejected') return 'rejected';
  if (r.arrived_at) return 'arrived';
  if (r.status === 'in_progress') return 'in_progress';
  if (r.first_opened_at || r.status !== 'received') return 'acknowledged';
  return 'sent';
}

async function incidentView(db, incidentId) {
  const i = await db.query(
    `SELECT ref_code, primary_type, phone, address_text, latitude, longitude, answers,
            created_at, location_updated_at
       FROM sos_incidents WHERE id = $1`,
    [incidentId]
  );
  if (!i.rows[0]) return null;
  const reps = await db.query(
    `SELECT r.tracking_code, r.status, r.created_at, r.first_opened_at, r.arrived_at, r.resolved_at,
            a.id AS agency_id, a.name_ar AS agency_name
       FROM reports r JOIN agencies a ON a.id = r.agency_id
      WHERE r.sos_incident_id = $1 AND r.deleted_at IS NULL
      ORDER BY a.id`,
    [incidentId]
  );
  return {
    incident: i.rows[0],
    agencies: reps.rows.map((r) => ({
      agency_id: r.agency_id,
      agency_name: r.agency_name,
      tracking_code: r.tracking_code,
      stage: stageOf(r),
      sent_at: r.created_at,
      acknowledged_at: r.first_opened_at,
      arrived_at: r.arrived_at,
      done_at: r.resolved_at,
    })),
  };
}

// بيتحقق إن اللي بيسأل هو صاحب الحادثة: حسابه، أو كود SOS + رقم الموبايل اللي اتسجّل بيه
async function findAuthorized(req) {
  const code = String(req.body?.code || '').trim().toUpperCase();
  if (!/^SOS-\d{4}-\d{3,}$/.test(code)) return null;
  const r = await pool.query('SELECT id, user_id, phone FROM sos_incidents WHERE ref_code = $1', [code]);
  const inc = r.rows[0];
  if (!inc) return null;
  const owner = req.user && inc.user_id && String(inc.user_id) === String(req.user.id);
  const phone = normalizeEgyptMobile(req.body?.phone);
  if (owner || (phone && phone === inc.phone)) return inc;
  return null;
}
const NOT_FOUND = { error: 'مفيش بلاغ SOS بالبيانات دي، راجع الكود ورقم الموبايل' };

/* ============================================================
   1) إرسال SOS — مفتوح للزائر والمسجّل
   ============================================================ */
router.post('/', optionalAuth, createLimit, async (req, res) => {
  const b = req.body || {};
  const userId = req.user ? req.user.id : null;

  const primary = PRIMARY[b.primary] ? b.primary : null;
  if (!primary) return res.status(400).json({ error: 'اختار نوع الحالة: إسعاف أو مطافي أو شرطة' });

  const injured = YN.includes(b.injured) ? b.injured : null;
  const fire = YN.includes(b.fire) ? b.fire : null;
  const hazards = Array.isArray(b.hazards) ? [...new Set(b.hazards.filter((h) => HAZARDS[h]))] : [];
  if ((hazards.includes('none') || hazards.includes('unknown')) && hazards.length > 1) {
    return res.status(400).json({ error: '"لا يوجد خطر إضافي" و"لا أعرف" مينفعش يتجمعوا مع اختيارات تانية' });
  }

  const phone = normalizeEgyptMobile(b.phone ?? b.guest_phone);
  if (!phone) return res.status(400).json({ error: 'رقم الموبايل مطلوب وبصيغة مصرية صحيحة (مثال: 01012345678)' });

  const lat = Number(b.latitude);
  const lng = Number(b.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return res.status(400).json({ error: 'حدد موقع الحادث' });
  }
  if (!isInEgypt(lat, lng)) return res.status(400).json({ error: EGYPT_OUT_MSG });

  const address = b.address_text ? String(b.address_text).trim().slice(0, 500) : null;
  const idem = b.idempotency_key ? String(b.idempotency_key).slice(0, 100) : null;

  const client = await pool.connect();
  try {
    // منع التكرار (وضع الأوفلاين أو ضغطتين)
    if (idem) {
      const ex = await client.query('SELECT id FROM sos_incidents WHERE idempotency_key = $1', [idem]);
      if (ex.rows[0]) {
        return res.json({ ...(await incidentView(client, ex.rows[0].id)), already_submitted: true });
      }
    }

    // الجهات المطلوبة من جدول الجهات الموجود
    const all = (await client.query('SELECT id, name_ar FROM agencies ORDER BY id')).rows;
    const wanted = dispatchKeys({ primary, injured, fire, hazards });
    const chosen = [];
    for (const k of wanted) {
      const a = all.find((x) => keyOfAgency(x.name_ar) === k);
      if (a && !chosen.some((c) => c.id === a.id)) chosen.push(a);
    }
    if (!chosen.some((c) => keyOfAgency(c.name_ar) === PRIMARY[primary].key)) {
      return res.status(503).json({ error: 'الجهة دي غير متاحة حاليًا، اتصل بالرقم المباشر' });
    }

    const lines = [`طلب مساعدة عاجلة (SOS) — ${PRIMARY[primary].ar}`];
    if (injured) lines.push(`مصابون أو أشخاص يحتاجون مساعدة طبية: ${YN_AR[injured]}`);
    if (fire) lines.push(`حريق أو دخان أو خطر اشتعال: ${YN_AR[fire]}`);
    if (hazards.length) lines.push(`أخطار إضافية: ${hazards.map((h) => HAZARDS[h]).join('، ')}`);
    lines.push(`الجهات المُبلَّغة: ${chosen.map((c) => c.name_ar).join('، ')}`);

    await client.query('BEGIN');
    const seq = await client.query("SELECT nextval('sos_ref_seq') AS n");
    const ref = `SOS-${new Date().getFullYear()}-${String(seq.rows[0].n).padStart(5, '0')}`;
    const inc = await client.query(
      `INSERT INTO sos_incidents
         (ref_code, user_id, phone, latitude, longitude, address_text, primary_type, answers, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9) RETURNING id`,
      [ref, userId, phone, lat, lng, address, primary, JSON.stringify({ injured, fire, hazards }), idem]
    );
    const incidentId = inc.rows[0].id;

    let i = 0;
    for (const a of chosen) {
      i += 1;
      const rep = await client.query(
        `INSERT INTO reports
           (user_id, agency_id, description, address_text, latitude, longitude,
            is_unknown_subtype, is_sos, guest_phone, sos_incident_id)
         VALUES ($1, $2, $3, $4, $5, $6, FALSE, TRUE, $7, $8)
         RETURNING id, tracking_code`,
        [userId, a.id, `${lines.join('\n')}\nرقم الحادثة: ${ref}`.slice(0, 2000), address, lat, lng, phone, incidentId]
      );
      const report = rep.rows[0];
      await client.query(
        `INSERT INTO report_status_history (report_id, status, notes, changed_by)
         VALUES ($1, 'received', $2, $3)`,
        [report.id, `تم إرسال بلاغ SOS للجهة (${ref})`, userId]
      );
      await recalcPriority(client, report.id); // SOS دايمًا حرج

      // إشعار لموظفي الجهة (بيشغّل إنذار SOS)، وفشله ما يوقعش الإرسال
      const sp = `notify_${i}`;
      await client.query(`SAVEPOINT ${sp}`);
      try {
        await client.query(
          `INSERT INTO notifications (user_id, report_id, link_url, title_ar, body_ar)
           SELECT u.id, $1::uuid, $2::text, 'بلاغ SOS عاجل', $3::text
             FROM users u
            WHERE u.role = 'agency_staff' AND u.agency_id = $4
              AND u.is_active = TRUE AND u.deleted_at IS NULL`,
          [report.id, `/staff/reports?open=${report.id}`, `${ref}${address ? ` — ${address.slice(0, 80)}` : ''}`, a.id]
        );
        await client.query(`RELEASE SAVEPOINT ${sp}`);
      } catch (nErr) {
        await client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
        console.error('sos agency notification failed:', nErr.message);
      }
    }
    await client.query('COMMIT');
    res.status(201).json(await incidentView(pool, incidentId));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505' && idem) {
      // طلب متكرر بنفس المفتاح اتنفّذ في نفس اللحظة
      const ex = await pool.query('SELECT id FROM sos_incidents WHERE idempotency_key = $1', [idem]).catch(() => null);
      if (ex?.rows[0]) return res.json({ ...(await incidentView(pool, ex.rows[0].id)), already_submitted: true });
    }
    console.error('sos create failed:', err);
    // مؤقتًا للتشخيص: كود/نص خطأ الداتابيز (نشيله بعد ما نحل المشكلة)
    res.status(500).json({ error: `خطأ في السيرفر [${err.code || 'no-code'}] ${String(err.message || '').slice(0, 160)}` });
  } finally {
    client.release();
  }
});

/* ============================================================
   2) متابعة SOS: كود مرجعي + رقم الموبايل (من غير حساب)، أو صاحب الحساب
   ============================================================ */
router.post('/track', optionalAuth, lookupLimit, async (req, res) => {
  try {
    const inc = await findAuthorized(req);
    if (!inc) return res.status(404).json(NOT_FOUND);
    res.json(await incidentView(pool, inc.id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

/* ============================================================
   3) تحديث الموقع (لو المواطن اتحرك): بيتحدّث عند كل الجهات الشغّالة
   ============================================================ */
router.post('/location', optionalAuth, lookupLimit, async (req, res) => {
  const lat = Number(req.body?.latitude);
  const lng = Number(req.body?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return res.status(400).json({ error: 'الموقع غير صحيح' });
  }
  if (!isInEgypt(lat, lng)) return res.status(400).json({ error: EGYPT_OUT_MSG });
  const address = req.body?.address_text ? String(req.body.address_text).trim().slice(0, 500) : null;

  const client = await pool.connect();
  try {
    const inc = await findAuthorized(req);
    if (!inc) return res.status(404).json(NOT_FOUND);

    await client.query('BEGIN');
    await client.query(
      `UPDATE sos_incidents
          SET latitude = $2, longitude = $3, address_text = COALESCE($4, address_text), location_updated_at = now()
        WHERE id = $1`,
      [inc.id, lat, lng, address]
    );
    const reps = await client.query(
      `UPDATE reports
          SET latitude = $2, longitude = $3, address_text = COALESCE($4, address_text)
        WHERE sos_incident_id = $1 AND deleted_at IS NULL AND status <> ALL($5::text[])
        RETURNING id, agency_id, tracking_code, status`,
      [inc.id, lat, lng, address, CLOSED]
    );
    let i = 0;
    for (const r of reps.rows) {
      i += 1;
      await client.query(
        `INSERT INTO report_status_history (report_id, status, notes, changed_by)
         VALUES ($1, $2, 'المواطن حدّث موقع البلاغ', NULL)`,
        [r.id, r.status]
      );
      await recalcPriority(client, r.id);
      const sp = `loc_${i}`;
      await client.query(`SAVEPOINT ${sp}`);
      try {
        await client.query(
          `INSERT INTO notifications (user_id, report_id, link_url, title_ar, body_ar)
           SELECT u.id, $1::uuid, $2::text, 'تحديث موقع بلاغ SOS', $3::text
             FROM users u
            WHERE u.role = 'agency_staff' AND u.agency_id = $4
              AND u.is_active = TRUE AND u.deleted_at IS NULL`,
          [r.id, `/staff/reports?open=${r.id}`, `بلاغ ${r.tracking_code}: المواطن حدّث موقعه`, r.agency_id]
        );
        await client.query(`RELEASE SAVEPOINT ${sp}`);
      } catch (nErr) {
        await client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
        console.error('sos location notification failed:', nErr.message);
      }
    }
    await client.query('COMMIT');
    res.json(await incidentView(pool, inc.id));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  } finally {
    client.release();
  }
});

module.exports = router;
module.exports.dispatchKeys = dispatchKeys; // للاختبار
module.exports.keyOfAgency = keyOfAgency;
