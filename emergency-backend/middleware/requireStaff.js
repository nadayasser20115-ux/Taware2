const requireAuth = require('./requireAuth');
const pool = require('../db');

async function checkStaff(req, res, next) {
  try {
    const r = await pool.query(
      `SELECT id, role, agency_id, is_active
         FROM users WHERE id = $1 AND deleted_at IS NULL`,
      [req.user.id]
    );
    const u = r.rows[0];
    if (!u || u.role !== 'agency_staff' || !u.is_active || !u.agency_id) {
      return res.status(403).json({ error: 'الصفحة دي للموظفين فقط' });
    }
    req.staff = { id: u.id, agency_id: u.agency_id };
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
}

module.exports = [requireAuth, checkStaff];