-- ============================================================
-- Tawari — Batch 19 migration (التحقق من رقم الموبايل بكود OTP)
-- phone_otps: أكواد مؤقتة (بتتخزن مشفّرة HMAC مش نص). آمن للتشغيل أكتر من مرة.
-- ============================================================
CREATE TABLE IF NOT EXISTS phone_otps (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone      text NOT NULL,
  code_hash  text NOT NULL,
  attempts   integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS phone_otps_phone_idx ON phone_otps (phone, created_at DESC);

-- علامة إن رقم الحساب اتحقق منه (الحسابات القديمة بتفضل فاضية)
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz;
