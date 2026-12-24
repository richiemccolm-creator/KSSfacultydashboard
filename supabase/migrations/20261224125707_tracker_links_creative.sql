-- Adds the Creative Industries Excel tracker to the links shown on the Tracking & Monitoring page.
-- Same rules as the other links: SharePoint only, staff read, admins write.
ALTER TABLE public.tracker_links
  ADD COLUMN creative_url TEXT CHECK (creative_url ~ '^https://[a-z0-9-]+\.sharepoint\.com/' AND char_length(creative_url) <= 2000);

GRANT INSERT (creative_url), UPDATE (creative_url) ON public.tracker_links TO authenticated;
