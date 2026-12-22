-- Adds the Senior Phase Excel tracker to the links shown on the Tracking & Monitoring page.
-- Same rules as the other links: SharePoint only, staff read, admins write.
ALTER TABLE public.tracker_links
  ADD COLUMN senior_url TEXT CHECK (senior_url ~ '^https://[a-z0-9-]+\.sharepoint\.com/' AND char_length(senior_url) <= 2000);

GRANT INSERT (senior_url), UPDATE (senior_url) ON public.tracker_links TO authenticated;
