-- Meeting notes: the faculty head's own notes from meetings they go to (PT
-- meetings, leadership meetings), written on fh_notes.html and kept as a log.
-- These are private. Department minutes that staff can read live in
-- department_meetings instead.
--
-- Only the person who wrote a note can see or change it. The page makes the id,
-- so a note started without a connection can be sent again without doubling up.
-- deleted_at hides a note until it is restored or deleted for good.

CREATE TABLE IF NOT EXISTS public.meeting_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '' CHECK (char_length(title) <= 200),
  meeting_date DATE NOT NULL DEFAULT CURRENT_DATE,
  body TEXT NOT NULL DEFAULT '' CHECK (char_length(body) <= 100000),
  used JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(used) = 'array'),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON COLUMN public.meeting_notes.used IS
  'Lines already turned into something: [{"text": "...", "as": "announcement" | "task"}].';

CREATE INDEX IF NOT EXISTS idx_meeting_notes_owner
  ON public.meeting_notes (owner_id, meeting_date DESC, created_at DESC);

ALTER TABLE public.meeting_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner reads own meeting notes" ON public.meeting_notes;
CREATE POLICY "Owner reads own meeting notes"
  ON public.meeting_notes FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Owner adds own meeting notes" ON public.meeting_notes;
CREATE POLICY "Owner adds own meeting notes"
  ON public.meeting_notes FOR INSERT TO authenticated
  WITH CHECK (owner_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Owner edits own meeting notes" ON public.meeting_notes;
CREATE POLICY "Owner edits own meeting notes"
  ON public.meeting_notes FOR UPDATE TO authenticated
  USING (owner_id = (SELECT auth.uid()))
  WITH CHECK (owner_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Owner deletes own meeting notes" ON public.meeting_notes;
CREATE POLICY "Owner deletes own meeting notes"
  ON public.meeting_notes FOR DELETE TO authenticated
  USING (owner_id = (SELECT auth.uid()));

-- Supabase grants every new table to anon and authenticated by default; start clean.
REVOKE ALL ON public.meeting_notes FROM anon, authenticated;
GRANT SELECT, DELETE ON public.meeting_notes TO authenticated;
GRANT INSERT (id, title, meeting_date, body, used) ON public.meeting_notes TO authenticated;
GRANT UPDATE (title, meeting_date, body, used, deleted_at) ON public.meeting_notes TO authenticated;

CREATE OR REPLACE FUNCTION public.meeting_notes_touch()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS meeting_notes_touch ON public.meeting_notes;
CREATE TRIGGER meeting_notes_touch
  BEFORE UPDATE ON public.meeting_notes
  FOR EACH ROW EXECUTE FUNCTION public.meeting_notes_touch();
