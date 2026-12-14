// إرسال الإيميلات (كود التحقق). المزوّد بيتحدد من MAIL_PROVIDER في .env:
//   console (الافتراضي) : بيطبع الإيميل في نافذة السيرفر — للتجربة بس، مفيش إيميل حقيقي بيتبعت
//   smtp                : إيميل حقيقي مجاني عن طريق Gmail أو Brevo (محتاج SMTP_HOST و SMTP_USER و SMTP_PASS)
let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) throw new Error('إعدادات SMTP ناقصة في .env');
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;
  // بنحمّل nodemailer هنا بس عشان وضع console يشتغل حتى لو لسه ما اتثبّتش
  const nodemailer = require('nodemailer');
  transporter = nodemailer.createTransport({ host, port, secure, auth: { user, pass } });
  return transporter;
}

async function sendMail(to, subject, text, html) {
  const provider = (process.env.MAIL_PROVIDER || 'console').toLowerCase();
  if (provider === 'smtp') {
    const from = process.env.MAIL_FROM || process.env.SMTP_USER;
    await getTransporter().sendMail({ from, to, subject, text, html });
    return;
  }
  console.log(`[MAIL:console] إلى ${to} | ${subject}\n${text}`);
}

async function sendOtpEmail(to, code) {
  const subject = 'كود التحقق - تطبيق طوارئ';
  const text = `كود التحقق الخاص بك: ${code}\nصالح لمدة 5 دقايق، ومتشاركوش مع حد.`;
  const html =
    '<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;max-width:420px;margin:auto;padding:24px;border:1px solid #eee;border-radius:12px">' +
    '<h2 style="margin:0 0 12px">كود التحقق</h2>' +
    '<p style="margin:0 0 16px">استخدم الكود ده لإكمال إنشاء حسابك في تطبيق طوارئ:</p>' +
    `<div style="font-size:32px;letter-spacing:8px;font-weight:bold;text-align:center;padding:14px;background:#f5f5f5;border-radius:8px" dir="ltr">${code}</div>` +
    '<p style="color:#666;font-size:13px;margin:16px 0 0">صالح لمدة 5 دقايق، ومتشاركوش مع حد. لو مطلبتش الكود تجاهل الرسالة.</p>' +
    '</div>';
  await sendMail(to, subject, text, html);
}

module.exports = { sendMail, sendOtpEmail };
