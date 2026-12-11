const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const requireAuth = require('../middleware/requireAuth');

const router = express.Router();

function normalizePhone(input) {
  let p = String(input || '').replace(/[\s\-()]/g, '');
  if (p.startsWith('+20')) {
    // تمام
  } else if (p.startsWith('0020')) {
    p = '+20' + p.slice(4);
  } else if (p.startsWith('20')) {
    p = '+' + p;
  } else if (p.startsWith('0')) {
    p = '+20' + p.slice(1);
  } else {
    return null;
  }
  return /^\+20[0-9]{10}$/.test(p) ? p : null;
}

// تعديل بيانات الحساب
router.patch('/', requireAuth, async (req, res) => {
  try {
    const sets = [];
    const params = [];
    const add = (col, val) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };

    if (req.body.full_name !== undefined) {
      const name = String(req.body.full_name).trim();
      if (name.length < 2) return res.status(400).json({ error: 'الاسم قصير جداً' });
      add('full_name', name.slice(0, 100));
    }
    if (req.body.email !== undefined) {
      const email = String(req.body.email).trim();
      if (email && !/^\S+@\S+\.\S+$/.test(email)) {
        return res.status(400).json({ error: 'البريد الإلكتروني غير صحيح' });
      }
      add('email', email || null);
    }
    if (req.body.phone !== undefined) {
      const phone = normalizePhone(req.body.phone);
      if (!phone) return res.status(400).json({ error: 'رقم الموبايل غير صحيح' });
      add('phone', phone);
    }
    if (sets.length === 0) return res.status(400).json({ error: 'مفيش بيانات للتعديل' });

    params.push(req.user.id);
    const result = await pool.query(
      `UPDATE users SET ${sets.join(', ')}
        WHERE id = $${params.length} AND deleted_at IS NULL
      RETURNING id, full_name, phone, email, role, agency_id, governorate_id`,
      params
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'المستخدم غير موجود' });
    res.json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'رقم الموبايل أو الإيميل مسجل بالفعل' });
    }
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// تغيير كلمة المرور
router.post('/change-password', requireAuth, async (req, res) => {
  try {
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password) {
      return res.status(400).json({ error: 'كلمة المرور الحالية والجديدة مطلوبين' });
    }
    if (String(new_password).length < 8) {
      return res.status(400).json({ error: 'كلمة المرور الجديدة لازم تكون 8 حروف على الأقل' });
    }
    const r = await pool.query(
      'SELECT password_hash FROM users WHERE id = $1 AND deleted_at IS NULL',
      [req.user.id]
    );
    if (!r.rows[0] || !(await bcrypt.compare(String(current_password), r.rows[0].password_hash))) {
      return res.status(401).json({ error: 'كلمة المرور الحالية غير صحيحة' });
    }
    const hash = await bcrypt.hash(String(new_password), 10);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.user.id]);
    res.json({ message: 'تم تغيير كلمة المرور' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// إعدادات الإشعارات
router.get('/notification-settings', requireAuth, async (req, res) => {
  try {
    const r = await pool.query(
      'SELECT notify_status_updates FROM users WHERE id = $1 AND deleted_at IS NULL',
      [req.user.id]
    );
    if (!r.rows[0]) return res.status(404).json({ error: 'المستخدم غير موجود' });
    res.json({ notify_status_updates: r.rows[0].notify_status_updates });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

router.patch('/notification-settings', requireAuth, async (req, res) => {
  try {
    if (typeof req.body.notify_status_updates !== 'boolean') {
      return res.status(400).json({ error: 'القيمة غير صحيحة' });
    }
    await pool.query('UPDATE users SET notify_status_updates = $1 WHERE id = $2', [
      req.body.notify_status_updates,
      req.user.id,
    ]);
    res.json({ notify_status_updates: req.body.notify_status_updates });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

module.exports = router;
