-- Class handover: one short note per lesson on shared Drama classes, laid out like the
-- Drama timetabled timeline spreadsheet. Like the shared spreadsheet, any signed-in
-- member of staff can read and write any lesson's note (cover staff included).
-- Each note is keyed by class, timetable teacher name, lesson date and period.
-- Who last saved it is recorded for the record but not shown on the page.
-- Changes are published to Supabase Realtime so open timelines update live.

CREATE TABLE IF NOT EXISTS public.class_handover_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_code TEXT NOT NULL CHECK (char_length(btrim(class_code)) BETWEEN 1 AND 24),
  teacher TEXT NOT NULL CHECK (char_length(btrim(teacher)) BETWEEN 1 AND 60),
  lesson_date DATE NOT NULL,
  lesson_slot TEXT NOT NULL CHECK (char_length(btrim(lesson_slot)) BETWEEN 1 AND 24),
  body TEXT NOT NULL DEFAULT '' CHECK (char_length(body) <= 600),
  updated_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (class_code, teacher, lesson_date, lesson_slot)
);

CREATE INDEX IF NOT EXISTS idx_class_handover_notes_date
  ON public.class_handover_notes (lesson_date);

ALTER TABLE public.class_handover_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can read class handover notes" ON public.class_handover_notes;
CREATE POLICY "Staff can read class handover notes"
  ON public.class_handover_notes FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Staff can add class handover notes" ON public.class_handover_notes;
CREATE POLICY "Staff can add class handover notes"
  ON public.class_handover_notes FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Staff can edit class handover notes" ON public.class_handover_notes;
CREATE POLICY "Staff can edit class handover notes"
  ON public.class_handover_notes FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Supabase grants every new table to anon and authenticated by default; start clean.
-- Clearing a note saves it as empty, so nobody needs DELETE.
-- The page saves with an upsert, which sets every column it sends, so those
-- columns need UPDATE. updated_by and updated_at are set by the trigger only.
REVOKE ALL ON public.class_handover_notes FROM anon, authenticated;
GRANT SELECT, INSERT ON public.class_handover_notes TO authenticated;
GRANT UPDATE (class_code, teacher, lesson_date, lesson_slot, body) ON public.class_handover_notes TO authenticated;

-- Stamp who saved it and when; tidy the text.
CREATE OR REPLACE FUNCTION public.class_handover_notes_stamp()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.body := btrim(COALESCE(NEW.body, ''));
  NEW.updated_by := auth.uid();
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS class_handover_notes_stamp ON public.class_handover_notes;
CREATE TRIGGER class_handover_notes_stamp
  BEFORE INSERT OR UPDATE ON public.class_handover_notes
  FOR EACH ROW EXECUTE FUNCTION public.class_handover_notes_stamp();

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.class_handover_notes;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;
