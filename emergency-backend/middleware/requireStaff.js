const requireAuth = require('./requireAuth');
const pool = require('../db');

async function checkStaff(req, res, next) {
  try {
    const r = await pool.query(
      `SELECT id, role, agency_id, is_active, account_status
         FROM users WHERE id = $1 AND deleted_at IS NULL`,
      [req.user.id]
    );
    const u = r.rows[0];
    // موظف الجهة لازم يكون حسابه معتمد (approved) عشان يستخدم أي ميزة للجهات
    if (u && u.role === 'agency_staff' && !u.is_active) {
      const why = {
        suspended: 'حساب الجهة موقوف مؤقتًا من الإدارة',
        rejected: 'تم رفض طلب تسجيل حساب الجهة',
      };
      return res.status(403).json({ error: why[u.account_status] || 'حساب الجهة في انتظار موافقة الإدارة' });
    }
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