-- ============================================================
-- Tawari — Batch 6B migration
-- آمن للتشغيل أكتر من مرة (IF NOT EXISTS / DROP NOT NULL)، ومبيمسحش أي بيانات.
-- شغّليه مرة واحدة في Supabase → SQL Editor قبل تشغيل النسخة الجديدة.
-- ============================================================

-- 1) SOS من غير حساب: البلاغ ممكن يكون من غير user_id
ALTER TABLE reports ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE report_status_history ALTER COLUMN changed_by DROP NOT NULL;

-- بيانات تواصل اختيارية للزائر عشان الجهة تقدر تتصل بيه
ALTER TABLE reports ADD COLUMN IF NOT EXISTS guest_name  text;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS guest_phone text;

-- 2) ردود الإدارة على رسائل الدعم (مربوطة بجدول contact_messages الموجود)
CREATE TABLE IF NOT EXISTS contact_message_replies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id  uuid NOT NULL REFERENCES contact_messages(id) ON DELETE CASCADE,
  sender_role text NOT NULL DEFAULT 'admin',
  sender_id   uuid,
  body        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_contact_message_replies_msg
  ON contact_message_replies (message_id, created_at);

-- السيرفر بيدخل بصلاحيات المالك، فتفعيل RLS بيمنع الوصول المباشر عبر الـ API العام
ALTER TABLE contact_message_replies ENABLE ROW LEVEL SECURITY;

-- 3) الإشعارات: إشعار الرد مش مرتبط ببلاغ، ومعاه لينك لفتح المحادثة
ALTER TABLE notifications ALTER COLUMN report_id DROP NOT NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS contact_message_id uuid;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link_url text;
CREATE INDEX IF NOT EXISTS idx_notifications_contact_msg
  ON notifications (user_id, contact_message_id) WHERE contact_message_id IS NOT NULL;
