// حدود مستوى الأولوية (عدّلها حسب رأيك بعد التجربة)
const LEVELS = { critical: 50, high: 40, medium: 30 };

function levelFor(score) {
  if (score >= LEVELS.critical) return 'critical';
  if (score >= LEVELS.high) return 'high';
  if (score >= LEVELS.medium) return 'medium';
  return 'low';
}

// بتحسب الأولوية وتحدّثها في جدول reports
async function recalcPriority(client, reportId) {
  const settingsRes = await client.query(
    'SELECT setting_key, setting_value FROM system_settings'
  );
  const w = {};
  for (const row of settingsRes.rows) w[row.setting_key] = Number(row.setting_value);

  const { rows } = await client.query(
    `SELECT r.is_sos, r.reporters_count, r.created_at, r.latitude, r.longitude,
            a.base_severity, u.trust_score,
            (SELECT MAX(st.severity_weight)
               FROM report_selected_subtypes rs
               JOIN agency_subtypes st ON st.id = rs.subtype_id
              WHERE rs.report_id = r.id) AS max_subtype_severity
       FROM reports r
       JOIN agencies a ON a.id = r.agency_id
       LEFT JOIN users u ON u.id = r.user_id
      WHERE r.id = $1`,
    [reportId]
  );
  const r = rows[0];
  if (!r) return null;

  const loc = await client.query(
    'SELECT get_location_sensitivity($1::double precision, $2::double precision) AS v',
    [r.latitude, r.longitude]
  );

  // كل عنصر من 0 لـ 100
  const severity = r.is_sos
    ? 100
    : r.max_subtype_severity ?? r.base_severity;
  const reporters = Math.min(100, r.reporters_count * 20); // 5 مبلغين = الحد الأقصى
  const location = loc.rows[0].v || 0;
  const trust = r.trust_score ?? 50;
  const hoursWaiting = (Date.now() - new Date(r.created_at).getTime()) / 3600000;
  const waiting = Math.min(100, (hoursWaiting / 24) * 100); // 24 ساعة = الحد الأقصى

  let score =
    severity * (w.weight_severity || 0) +
    reporters * (w.weight_reporters || 0) +
    location * (w.weight_location || 0) +
    trust * (w.weight_trust || 0) +
    waiting * (w.weight_waiting || 0);

  if (r.is_sos) score = Math.max(score, LEVELS.critical); // SOS دايماً حرج
  score = Math.round(score * 100) / 100;
  const level = levelFor(score);

  await client.query(
    'UPDATE reports SET priority_score = $1, priority_level = $2 WHERE id = $3',
    [score, level, reportId]
  );
  return { score, level };
}

// بتحدّث أولوية كل البلاغات المفتوحة (بتتنادى كل فترة من server.js)
async function refreshAllPriorities(db) {
  const { rows } = await db.query(
    `SELECT id FROM reports
      WHERE deleted_at IS NULL
        AND status IN ('received','under_review','in_progress','reopened')`
  );
  for (const r of rows) {
    await recalcPriority(db, r.id);
  }
}

module.exports = { recalcPriority, refreshAllPriorities };