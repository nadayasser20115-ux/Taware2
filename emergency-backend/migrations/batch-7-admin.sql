-- ============================================================
-- Tawari — Batch 7 migration (إدارة الجهات + صندوق رسائل الإدارة)
-- آمن للتشغيل أكتر من مرة، ومبيمسحش ولا بيعدّل أي بيانات موجودة غير تعبئة الحالة الجديدة.
-- شغّليه مرة واحدة في Supabase → SQL Editor قبل تشغيل النسخة الجديدة من السيرفر.
-- (لازم تكون شغّلتي batch-6b.sql قبله)
-- ============================================================

-- 1) حالة حساب الجهة: pending / approved / rejected / suspended
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at        timestamptz NOT NULL DEFAULT now();
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_status    text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS status_changed_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS status_changed_by uuid;

-- تعبئة الحالة للحسابات الموجودة: المفعّل = approved، غير المفعّل = pending
UPDATE users
   SET account_status = CASE WHEN is_active THEN 'approved' ELSE 'pending' END
 WHERE role = 'agency_staff' AND account_status IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_account_status_chk') THEN
    ALTER TABLE users ADD CONSTRAINT users_account_status_chk
      CHECK (account_status IS NULL OR account_status IN ('pending','approved','rejected','suspended'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_users_staff_status
  ON users (account_status) WHERE role = 'agency_staff' AND deleted_at IS NULL;

-- 2) رسائل التواصل: الأدمن قرأها ولا لأ (منفصل عن "تم الرد")
ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS admin_read_at timestamptz;

-- الرسائل اللي اتعالجت قبل كده تتعلّم مقروءة، والجديدة تفضل غير مقروءة
UPDATE contact_messages
   SET admin_read_at = created_at
 WHERE status <> 'new' AND admin_read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_contact_messages_unread
  ON contact_messages (created_at DESC) WHERE admin_read_at IS NULL;
