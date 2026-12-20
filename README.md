# RASHED – Digital Growth Expert (Website + Admin CMS)
Node.js >= 22.13, no npm dependencies. SQLite (built-in), vanilla JS front end.

## Run
    ADMIN_EMAIL=you@mail.com ADMIN_PASSWORD='StrongPass123' node server.js   # http://localhost:3000
    node test.js
Admin panel: **/gogorashed** (the hidden URL is not security by itself; the login, hashing, rate limit and roles are).
Without ADMIN_* a random first password is printed once in the terminal.

## Admin
Dashboard, Services, Case Studies, FAQs, Messages, SEO & Tools (Search Console code, siteUrl, robots.txt, redirects, per-page title/description/canonical/Open Graph/noindex), Media (upload + alt text), Users & roles, Settings (brand, hero text/buttons/image, stats, about text/image, contact info, footer, maintenance), Audit log.
sitemap.xml and robots.txt are generated live (/sitemap.xml, /robots.txt).

## Deploy (VPS)
1. Install Node 22+, copy this folder, set env: NODE_ENV=production PORT=3000 ADMIN_EMAIL ADMIN_PASSWORD.
2. Run with pm2 or systemd: `pm2 start server.js --name rashed`.
3. Put Caddy or Nginx in front for HTTPS (cookies are Secure in production, HSTS is sent). Caddy: `yourdomain.com { reverse_proxy localhost:3000 }`
4. Admin > SEO & Tools: set Site URL, paste the Search Console code, then submit /sitemap.xml in Search Console.
5. Back up `data.db` and the `uploads/` folder.

## Not included
Full server-side rendering of page content, per-section visual page builder, editable menu/footer link lists, automatic WebP conversion/resizing, forgot-password email, real email sending, a measured Lighthouse score.

## v2 additions
- Hero / Services / Case-Studies / About illustrations as inline SVG, lucide-style icons, case-study cover images (`public/img/case-*.svg`).
- About page: checklist, expertise pills, working process, experience stats (Admin → Settings keys `exp1v/exp1l … exp3v/exp3l`).
- Contact page: Email / WhatsApp / Location rows (WhatsApp row appears only after you enter a number in Settings — no number is invented), FAQ, form, "Let's Grow Together" panel.
- Footer social icons appear only for URLs set in Settings (`facebook, x, youtube, linkedin, instagram`).
- Brand colours editable in Settings (`primary`, `navy` as hex).
- Mobile menu has a "Hire Me" button.
- Tests: `node test.js` (API, 36 checks). Browser tests were run separately with Playwright (93 checks) and are not included in this zip.

## Opening the site
- **Double-click `index.html`** → opens an offline demo in any browser (no install; data is stored in the browser only).
- **Real site (server + database):** double-click `start.bat` (Windows) or run `./start.sh` (Mac/Linux). Needs Node.js 22.13+. Then open http://localhost:3000 — admin at /gogorashed.
- Note: `views/template.html` is the server's page; it cannot be opened by double-click because it needs the server.

## Deploy on Vercel
- Import the folder/repo in Vercel (Framework: **Other**, leave Build Command empty). `vercel.json` + `api/index.js` route every request to the Node server.
- Set Environment Variables: `ADMIN_EMAIL`, `ADMIN_PASSWORD` (and optionally `NODE_ENV=production`).
- LIMITATION: Vercel has no permanent disk. Database/uploads live in `/tmp` and reset on cold starts, so admin edits, contact messages, uploads and logins are NOT permanent there. For a permanent CMS use a VPS/Render/Railway/Fly (see Deploy VPS), or move the DB to Turso/Neon.
