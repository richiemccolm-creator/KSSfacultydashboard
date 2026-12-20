-- Links to the Excel trackers kept in Glow (SharePoint), shown as cards on the tracking page.
-- One row holds the current set, so all the links are saved together or not at all.
-- Staff on the Hub allowlist can read it; only admins can change it. Nobody needs DELETE:
-- a link is removed by clearing it. SharePoint still decides who can open each file.

CREATE TABLE public.tracker_links (
  id TEXT PRIMARY KEY DEFAULT 'current' CHECK (id = 'current'),
  session TEXT NOT NULL DEFAULT '' CHECK (char_length(session) <= 12),
  drama_url TEXT CHECK (drama_url ~ '^https://[a-z0-9-]+\.sharepoint\.com/' AND char_length(drama_url) <= 2000),
  art_url TEXT CHECK (art_url ~ '^https://[a-z0-9-]+\.sharepoint\.com/' AND char_length(art_url) <= 2000),
  photo_url TEXT CHECK (photo_url ~ '^https://[a-z0-9-]+\.sharepoint\.com/' AND char_length(photo_url) <= 2000),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.tracker_links ENABLE ROW LEVEL SECURITY;

-- allowed_emails only ever shows people their own row, so this is true for Hub staff alone.
CREATE POLICY "Hub staff can view tracker links"
  ON public.tracker_links FOR SELECT
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.allowed_emails a WHERE a.email = (SELECT auth.jwt() ->> 'email')));

CREATE POLICY "Admins can add tracker links"
  ON public.tracker_links FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_admin_user()));

CREATE POLICY "Admins can change tracker links"
  ON public.tracker_links FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin_user()))
  WITH CHECK ((SELECT public.is_admin_user()));

-- Supabase grants every new table to anon and authenticated by default; start clean.
-- updated_by and updated_at are set by the trigger only.
REVOKE ALL ON public.tracker_links FROM anon, authenticated;
GRANT SELECT ON public.tracker_links TO authenticated;
GRANT INSERT (id, session, drama_url, art_url, photo_url) ON public.tracker_links TO authenticated;
GRANT UPDATE (id, session, drama_url, art_url, photo_url) ON public.tracker_links TO authenticated;

CREATE FUNCTION public.tracker_links_stamp()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_by := auth.uid();
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER tracker_links_stamp
  BEFORE INSERT OR UPDATE ON public.tracker_links
  FOR EACH ROW EXECUTE FUNCTION public.tracker_links_stamp();
