-- ============================================================
-- Tawari — Batch 20 migration (التحقق من الإيميل بكود OTP)
-- بيعدّل جدول phone_otps الموجود من batch-19 عشان الكود يتربط بالإيميل.
-- إضافي وآمن للتشغيل أكتر من مرة، ومبيمسحش أي بيانات.
-- ============================================================
ALTER TABLE phone_otps ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE phone_otps ALTER COLUMN phone DROP NOT NULL;
CREATE INDEX IF NOT EXISTS phone_otps_email_idx ON phone_otps (email, created_at DESC);

-- علامة إن إيميل الحساب اتحقق منه (الحسابات القديمة بتفضل فاضية)
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
