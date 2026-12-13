const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // التحقق من شهادة السيرفر بيتفعّل بـ DB_SSL_STRICT=true (ويفضّل مع DB_SSL_CA) — الافتراضي زي ما كان
  ssl: {
    rejectUnauthorized: process.env.DB_SSL_STRICT === 'true',
    ...(process.env.DB_SSL_CA ? { ca: process.env.DB_SSL_CA.replace(/\\n/g, '\n') } : {}),
  },
});

module.exports = pool;