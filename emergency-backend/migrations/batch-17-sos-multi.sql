-- ============================================================
-- Tawari — Batch 17 migration (SOS متعدد الجهات + المتابعة بكود مرجعي)
-- آمن للتشغيل أكتر من مرة، ومبيمسحش ولا بيعدّل أي بيانات موجودة.
-- خدي Backup من Supabase قبله، وشغّليه قبل ما ترفعي الباك اند الجديد.
-- ============================================================

-- رقم مرجعي متسلسل لحوادث SOS (SOS-2026-00001)
CREATE SEQUENCE IF NOT EXISTS sos_ref_seq;

-- حادثة SOS واحدة، تحتها بلاغ مستقل لكل جهة
CREATE TABLE IF NOT EXISTS sos_incidents (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref_code            text NOT NULL UNIQUE,
  user_id             uuid,
  phone               text NOT NULL,
  latitude            double precision NOT NULL,
  longitude           double precision NOT NULL,
  address_text        text,
  primary_type        text NOT NULL CHECK (primary_type IN ('ambulance', 'fire', 'police')),
  answers             jsonb NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key     text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  location_updated_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_sos_incidents_idem
  ON sos_incidents (idempotency_key) WHERE idempotency_key IS NOT NULL;

-- ربط كل بلاغ بحادثته + توقيتات "الجهة فتحت البلاغ" و"وصلت الموقع"
ALTER TABLE reports ADD COLUMN IF NOT EXISTS sos_incident_id uuid REFERENCES sos_incidents(id);
ALTER TABLE reports ADD COLUMN IF NOT EXISTS first_opened_at timestamptz;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS arrived_at      timestamptz;
CREATE INDEX IF NOT EXISTS idx_reports_sos_incident
  ON reports (sos_incident_id) WHERE sos_incident_id IS NOT NULL;
