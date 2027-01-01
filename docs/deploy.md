# Deploying

The site is at <https://dclassified.hiiruki.moe>. The other files are at <https://dclassified.pages.dev>, with canonical links to the first address. The pages of the sites (`/dc/<slug>`) exist only at the first address.

GitHub Actions builds once, tests that build in five parallel jobs, uploads what changed in `build/dc`, `build/city`, `build/og` and `data/logos` to Cloudflare R2, drops the built ones from `build/`, and deploys the rest to Cloudflare Pages. Do not connect the repository to Cloudflare's own Git integration, because that would build it a second time.

- Push to `main`: production. A newer push replaces an older one whose tests have not started yet.
- Pull request from this repository: preview at `pr-<number>.dclassified.pages.dev`. The exact URL is in the run summary. It writes nothing to R2, because the one bucket is production.
- Pull request from a fork: checks only, no preview.
- Release pull request: no checks and no preview, because it only changes the version and the changelog. Merging it to `main` builds and deploys, without the browser tests when the commit before it passed them. Merged right after a push, it replaces that push and everything runs once.

The repository uses SHA-256 object IDs, which GitHub offers as a preview. Git 2.30 or later is enough to clone it, but a tool that expects commit IDs of 40 characters can fail. The format cannot be changed later.

## 1. Cloudflare

Set up once:

- A Pages project `dclassified` without a Git connection, production branch `main`.
- The custom domain `dclassified.hiiruki.moe` on that project, and a proxied `CNAME` record from it to `dclassified.pages.dev` in the zone `hiiruki.moe`.
- A configuration rule in the zone that turns Web Analytics off for `dclassified.hiiruki.moe` only. The zone adds it to every other host, and the about page promises no tracking.
- An R2 bucket `dclassified-dc`. The deploy job copies `build/dc`, `build/404.html`, `build/city`, `build/og` and `data/logos` there with `scripts/upload-dc-pages.ts`, which skips what the bucket already holds with the same content. Site pages, city pages (`R2_PREFIX=city`) and site social cards (`R2_PREFIX=og`) are stored in packs, because R2 charges for writes. [r2.md](r2.md) explains the packs and the costs.
- A Worker `dc-pages`, from `workers/dc-pages.js`, with an R2 binding `PAGES` to that bucket and the routes `dclassified.hiiruki.moe/dc/*`, `dclassified.hiiruki.moe/city/*`, `dclassified.hiiruki.moe/og/*`, `dclassified.hiiruki.moe/photos/*`, `dclassified.hiiruki.moe/logos/*` and `dclassified.hiiruki.moe/datasheets/*`. It serves `/dc/<slug>` and `/city/<country>/<city>` from the bucket, a 302 to the map for a browser that opens a copied link `/dc/<slug>?map`, `404.html` for a slug that is not there, a 308 from a trailing slash, the site social cards under `/og/<slug>.webp`, the site photographs under `/photos/` that `scripts/directories/photos.mjs` puts in the bucket, and the operator logos under `/logos/operators/` and `/logos/color/` from `data/logos`. Cloudflare Pages Free holds 20,000 files, which one HTML file per site and one per city outgrows. The Worker's configuration is `workers/wrangler.jsonc`, including the R2 binding, routes, Workers Logs and Workers Traces observability; deploy it with `cd workers && wrangler deploy`. CI does not deploy the Worker. It has two modules, `dc-pages.js` and `packs.js`. Uploading them with the Workers API creates a version; send a deployment of that version at 100% or the routes keep serving the previous one.
- Offline datasheet PDFs (751 files, about 1.0 GB) live in the same R2 bucket under `datasheets/`; their index is the small tracked file `data/datasheets.json` and the Worker serves them at `/datasheets/<file>` as `application/pdf`. They are not part of the Pages build or git. Refresh them manually with `R2_PREFIX=datasheets node scripts/upload-dc-pages.ts pipeline/.cache/datasheets`; the local PDFs belong in the ignored `pipeline/.cache/datasheets/` cache and can be deleted.
- An account API token named `dclassified site pages (R2)` with **Workers R2 Storage Bucket Item > Read and Write** for this account. Its access key id is the token id and its secret access key is the SHA-256 hex digest of the token value. Both go in the secrets below.
- An account API token named `dclassified GitHub Actions` with one permission, **Cloudflare Pages > Edit**, for this account only. Cloudflare cannot limit it to one project, so it could also deploy to the other Pages projects of the account. To replace it, roll it under **Manage Account > Account API Tokens** and save the new value as the secret below.

What the zone does to `dclassified.hiiruki.moe`, and not to `dclassified.pages.dev`:

- **Bot Fight Mode** adds an inline script to every page. The Content Security Policy blocks it, which leaves an error in the console and changes nothing else. On the Free plan it can only be turned off for the whole zone.
-
- **Speed Brain** makes browsers fetch a page before a click. Cloudflare answers 503 to such a request when the page is not in its cache. The visit itself gets a 200.
- **Managed robots.txt** puts rules against crawlers for AI training in front of ours.

## 2. GitHub secrets and variables

Under **Settings > Secrets and variables > Actions** there are four repository secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`. Never put them in a file, an issue or a chat. Without the token, CI still runs every check and skips the deploy with a notice.

On the **Variables** tab next to it, both optional. They are read when the site is built, so a change needs a new build:

| Variable | Used for | Without it |
|---|---|---|
| `SITE_URL` | Address of the site in the sitemap, canonical links and social images | `https://dclassified.hiiruki.moe` |
| `REPO_URL` | Where the pages send corrections | The repository the workflow runs in |

A build on your own machine reads the same names from `.env`. See `.env.example`.

## 3. GitHub settings

- **General > Pull Requests:** allow squash merging only, with the default message **Pull request title and description**. release-please reads the title, and any `BREAKING CHANGE:` footer in the description.
- **Actions > General > Workflow permissions:** keep read-only, and turn on **Allow GitHub Actions to create and approve pull requests**. release-please and the data refresh need it.
- **Label** `correction`, set by the correction form. GitHub drops a label from the form when it does not exist.
- **Optional, Rules > Rulesets > New branch ruleset**, targeting `main`: restrict deletions, block force pushes, require a pull request, and require the status checks `build`, `e2e 1` to `e2e 4`, `lighthouse` and `pr-title`. The checks can be selected after they have run once.

## Releases

`CHANGELOG.md` and the version in `package.json` were written by hand up to 0.4.0, before anything was published. From then on release-please owns both. The map, the list and the about page show the version and link to the changelog.

The first release is published by hand, so that the next one has something to compare with: `gh release create v0.4.0 --target main --title v0.4.0 --notes "See CHANGELOG.md"`.

release-please keeps a pull request open with the next version and changelog. Merging it creates the tag and the GitHub release. It can be merged without **Approve workflows to run**: CI skips it, and the commits it releases were tested on `main`.

Before 1.0.0, a breaking change bumps the minor version. Version 1.0.0 only happens on purpose, through a commit with the footer `Release-As: 1.0.0`.

## Weekly data refresh

`data-refresh.yml` runs every Monday at 04:23 UTC, or by hand from the Actions tab. It reads the sources, runs the checks that need no browser, and opens the pull request `chore(data): refresh openstreetmap extract` with the summary as its text. If last week's is still open, it is replaced.

- **Your click:** the checks of that pull request wait for **Approve workflows to run**. Read the summary, approve, then squash-merge. The merge publishes the data.
- **No pull request** when nothing but dates changed.
- **The run fails, without a pull request,** when a source does not answer, more than 5% of the sites are gone, or a check fails. The summary on the run page lists the removed sites. Do not start it again and again: the pipeline already waits and retries, and Overpass is a free service.
- GitHub turns scheduled workflows off after 60 days without activity in the repository. Turn it on again in the Actions tab.

## Corrections

Site pages link to OpenStreetMap or to the form in `.github/ISSUE_TEMPLATE/correction.yml`. The field IDs `site`, `kind`, `details` and `source` are used in those links, so do not rename them.

## What the checks cannot tell you

GitHub runners have no GPU, so WebGL runs in software. Lighthouse can fail a run on loading, layout shift, accessibility, best practices and SEO. Total Blocking Time above 200 ms, the stand-in for Interaction to Next Paint, only gives a warning, because software WebGL inflates it. Interaction delay and frame rates have to be measured on real devices.

## Any other static host

`pnpm build` writes a plain static site to `build/`, site pages under `dc/` included. `static/_headers` and the R2 Worker serve the same headers on Cloudflare; on another host set them yourself. For Nginx:

```nginx
map $uri $cache_control {
	default              "public, max-age=0, must-revalidate";
	~^/_app/immutable/   "public, max-age=31536000, immutable";
	~^/(map|social)/     "public, max-age=86400";
}

# A copied link to a site: its page with its card for a chat program, the map for a browser.
map "$args $http_sec_fetch_dest $http_user_agent" $opens_map {
	default 0;
	"~^map(&\S*)? document (?!.*facebookexternalhit)" 1;
}

server {
	listen 80;
	root /srv/dclassified/build;

	gzip on;
	gzip_types text/css application/javascript text/javascript application/json application/xml text/xml image/svg+xml;

	error_page 404 /404.html;

	add_header Cache-Control $cache_control;
	add_header Content-Security-Policy "frame-ancestors 'none'";
	add_header Cross-Origin-Opener-Policy same-origin;
	add_header Referrer-Policy strict-origin-when-cross-origin;
	add_header X-Content-Type-Options nosniff;
	add_header X-Frame-Options DENY;

	location / {
		try_files $uri $uri.html $uri/index.html =404;
	}

	location /dc/ {
		if ($opens_map) {
			return 302 /;
		}
		try_files $uri $uri.html =404;
	}
}
```

Serve it over HTTPS, and then add the `Strict-Transport-Security` and `Permissions-Policy` lines from `static/_headers`.
