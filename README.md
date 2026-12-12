# CareerTrack
Static SPA with Supabase Auth, PostgreSQL and private Storage.

## Setup
1. In your Supabase project, run schema.sql once in SQL Editor (use a fresh project/schema; review existing tables/policies first).
2. Copy the project URL and publishable (or legacy anon) key into config.js. Never use a secret/service role key.
3. Enable email/password authentication and email confirmation. Configure Google provider with your own Google OAuth client ID and secret in Supabase; add the Supabase callback URL to Google Cloud authorized redirect URIs.
4. In Supabase Authentication URL Configuration set Site URL and allowed redirect URL to your GitHub Pages URL (including repository path). For local testing add http://localhost:8000/.
5. Serve this folder locally with `python -m http.server 8000` and open http://localhost:8000/. Do not open index.html directly as a file.
6. Upload folder contents to a GitHub repository root, enable Pages from the main branch root, and open the Pages URL. Internet access is required for Supabase and CDN modules.

## Acceptance checks before use
Create two accounts and verify each cannot read/edit the other's applications, history or documents, including direct API calls. Test email confirmation, Google login, password recovery, add/edit/archive/delete, file upload/download/delete, oversize rejection, theme persistence, search, table/card views, date reminders, CSV/XLSX and ZIP export. Verify mobile layout. This package has not been tested against a live Supabase project.

## Notes
In-app reminders are date-based and only appear when visiting the site. ZIP backup includes original documents plus JSON records/history, but there is no automatic restore UI. Export and listing currently use Supabase default row limits; pagination is needed for large accounts. File/database operations are separate and interrupted operations may leave orphaned files; administrators should periodically review storage. Dependencies are loaded from public CDNs. No external notifications. The schema is intended for one-time setup, not repeated migrations.
# careertrack
