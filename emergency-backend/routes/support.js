const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../db');

const router = express.Router();
const TYPES = ['contact', 'technical', 'password_reset'];

// رسالة دعم / تواصل / طلب استعادة كلمة المرور (مفتوحة حتى من غير تسجيل دخول)
router.post('/', async (req, res) => {
  try {
    const { full_name, phone, email, type, subject, message } = req.body;

    let userId = null;
    const header = req.headers.authorization || '';
    if (header.startsWith('Bearer ')) {
      try {
        userId = jwt.verify(header.slice(7), process.env.JWT_SECRET).id;
      } catch {
        userId = null;
      }
    }

    const t = TYPES.includes(type) ? type : 'contact';
    const text = String(message || '').trim();
    if (text.length < 5) return res.status(400).json({ error: 'اكتب رسالتك (5 حروف على الأقل)' });
    if (!userId && !phone && !email) {
      return res.status(400).json({ error: 'اكتب رقم الموبايل أو الإيميل عشان نقدر نرد عليك' });
    }
    if (email && !/^\S+@\S+\.\S+$/.test(String(email))) {
      return res.status(400).json({ error: 'البريد الإلكتروني غير صحيح' });
    }

    await pool.query(
      `INSERT INTO contact_messages (user_id, full_name, phone, email, type, subject, message)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        userId ? String(userId) : null,
        full_name ? String(full_name).trim().slice(0, 100) : null,
        phone ? String(phone).trim().slice(0, 30) : null,
        email ? String(email).trim().slice(0, 150) : null,
        t,
        subject ? String(subject).trim().slice(0, 150) : null,
        text.slice(0, 3000),
      ]
    );
    res.status(201).json({ message: 'تم إرسال رسالتك' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

module.exports = router;
