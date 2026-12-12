-- ============================================================
-- Tawari — Batch 11 migration (صور البلاغات)
-- آمن للتشغيل أكتر من مرة. شغّليه في Supabase → SQL Editor قبل ما ترفعي الباك اند الجديد.
-- صورة واحدة لكل بلاغ (JPG/PNG، حد أقصى 5 ميجا)، بتتخزن في الداتابيز نفسها.
-- ============================================================
CREATE TABLE IF NOT EXISTS report_images (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id  uuid NOT NULL UNIQUE REFERENCES reports(id) ON DELETE CASCADE,
  mime       text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png')),
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  data       bytea NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
