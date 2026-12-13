-- ============================================================
-- Tawari — Batch 15 migration (صور البلاغات — جدول جديد باسم مختلف)
-- جدول report_images كان موجود عندك قبل كده بأعمدة مختلفة، فمش هنلمسه.
-- ده جدول جديد اسمه report_photos. آمن للتشغيل أكتر من مرة.
-- ============================================================
CREATE TABLE IF NOT EXISTS report_photos (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id  uuid NOT NULL UNIQUE REFERENCES reports(id) ON DELETE CASCADE,
  mime       text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png')),
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  data       bytea NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
