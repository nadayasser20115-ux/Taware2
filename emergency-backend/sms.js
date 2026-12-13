// إرسال الرسائل النصية. المزوّد بيتحدد من SMS_PROVIDER في .env:
//   console (الافتراضي) : بيطبع الرسالة في نافذة السيرفر — للتجربة والتطوير بس، مفيش رسالة حقيقية بتتبعت
//   twilio              : رسالة حقيقية (محتاج TWILIO_ACCOUNT_SID و TWILIO_AUTH_TOKEN و TWILIO_FROM)
// لإضافة مزوّد تاني (مثلاً مزوّد مصري): أضيفي فرع جديد هنا يبعت الطلب لـ API بتاعه.
async function sendSms(phone, text) {
  const provider = (process.env.SMS_PROVIDER || 'console').toLowerCase();
  if (provider === 'twilio') {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_FROM;
    if (!sid || !token || !from) throw new Error('إعدادات Twilio ناقصة في .env');
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: phone, From: from, Body: text }),
    });
    if (!r.ok) throw new Error(`Twilio رفض الإرسال (${r.status})`);
    return;
  }
  console.log(`[SMS:console] إلى ${phone}: ${text}`);
}

module.exports = { sendSms };
