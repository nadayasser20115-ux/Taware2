-- ============================================================
-- Tawari — Batch 18 migration (صورة إثبات الحل)
-- الموظف يرفع صورة بعد معالجة البلاغ، والمواطن يشوفها في التتبع.
-- جدول جديد منفصل عن report_photos (صورة المواطن) — آمن للتشغيل أكتر من مرة.
-- ============================================================
CREATE TABLE IF NOT EXISTS report_resolution_photos (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id  uuid NOT NULL UNIQUE REFERENCES reports(id) ON DELETE CASCADE,
  mime       text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png')),
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  data       bytea NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
