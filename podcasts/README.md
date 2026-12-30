# Podcast Studio

The staff route is `faculty-hub.html?panel=embed-podcasts`. The Hub's auth guard and panel router remain responsible for login and navigation. Only the bottom dock owns the active player. A reload, sign-out, close or episode switch ends the session. The provider owns playback, seeking, availability, cookies and previews. Opening a player does not imply listening. **Log listen** records the most recent staff-confirmed listen for each episode, independently of CPD minutes.

## Preview and release

Run `node --test podcasts/catalogue.test.mjs` and `npx playwright test podcast-studio.spec.js`. The browser test intercepts Supabase and blocks external players. Use separate, allowlisted test users on a disposable Supabase branch for deployment testing. Apply `supabase/migrations/20261230120000_podcast_studio.sql` there after the existing allowlist and school manager migrations. Never point the preview at production. The UI intentionally stops if the catalogue or personal records cannot be read.

Before release, test Safari on a school iPad and the school network. Press Play in each embed, seek, move to Home, listen, return, pause, switch and close. Verify source fallback when media is filtered. A cross-origin frame load does not prove successful playback. Retry and publisher links stay available.

## Editorial workflow

Faculty Head or admin users can open **Manage**, select an existing episode or **Add episode**, enter collections and sort position, then preview before publishing. Featured episodes sort first. Shared edits override the bundled seed by ID. Archive hides an episode without deleting anyone’s record. Refresh other open sessions to fetch catalogue changes. Only publish checked descriptions, publisher artwork and sourced quiz answers. The seed uses each linked publisher description or episode title, with separate faculty prompts. The SENDcast duration comes from its supplied Libsyn player because the source page also has a shorter video. Spotify may serve a preview for Changing Conversations.

The existing Learning & Teaching export lists completed course stages. There is no general CPD submission API in this workflow. Copying a draft writes text to the clipboard only. Staff must enter time, personal reflection and impact themselves. Drafts are private by authenticated owner and episode. Wait for **Draft saved** before switching devices. Sign into the same staff account and open the same episode. The Studio checks the server when it opens, when its tab becomes visible and when the window regains focus. An outdated save is rejected by the database. If a conflict appears, copy your local text before choosing **Load latest**, then reapply any changes. Unsaved edits stay in memory and do not transfer across devices.

To test the migration, use two independent browser profiles signed into the same test account. Save a reflection and minutes in one, then open the episode in the other. Change impact in the second and refocus the first. Verify that the updated impact appears without restarting playback. For a conflict test, leave both open side by side, save in one and edit the stale copy without refreshing. Confirm the server rejects the stale version. Check that a different account sees no draft.
