// أدوات مشتركة لتحديد المعدّل (في الذاكرة) — بتتصفّر مع إعادة تشغيل السيرفر

// IP العميل. لو السيرفر وراء proxy موثوق: اضبطي TRUST_PROXY في .env (مثلاً 1)
// فإكسبريس بيحسب req.ip صح ومحدّش يقدر يزوّر الهيدر. من غيرها بنرجع للسلوك القديم.
function clientIp(req) {
  if (process.env.TRUST_PROXY) return req.ip || 'unknown';
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || 'unknown';
}

// عدّاد نافذة زمنية: hit(key) بيزوّد ويرجّع true لو عدّى الحد، count/clear للتحكم اليدوي
function makeCounter(max, windowMs) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) {
      const fresh = v.filter((t) => now - t < windowMs);
      if (fresh.length) hits.set(k, fresh); else hits.delete(k);
    }
  }, windowMs).unref();
  const fresh = (k) => (hits.get(k) || []).filter((t) => Date.now() - t < windowMs);
  return {
    blocked: (k) => fresh(k).length >= max,
    add: (k) => hits.set(k, [...fresh(k), Date.now()]),
    clear: (k) => hits.delete(k),
  };
}

// Middleware جاهز: بيعدّ كل طلب لنفس الـ IP
function ipLimiter(max, windowMs, message) {
  const c = makeCounter(max, windowMs);
  return (req, res, next) => {
    const ip = clientIp(req);
    if (c.blocked(ip)) return res.status(429).json({ error: message });
    c.add(ip);
    next();
  };
}

module.exports = { clientIp, makeCounter, ipLimiter };
