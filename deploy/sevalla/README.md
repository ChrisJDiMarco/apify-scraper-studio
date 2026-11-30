# Golden Thread on Sevalla

> This repo is public, so the live address, resource ids and people's names are left out here. The filled-in copy is
> `deploy/sevalla/README.private.md`, which git ignores (`.git/info/exclude`) and which stays on the deploying machine.

Production URL: https://<production host>

- Application: `Golden Thread` (`<id>`).
- Region: Ashburn, USA.
- Source: `ChrisJDiMarco/apify-scraper-studio`, branch `main`, root `Dockerfile`.
- Process: one S1 web instance (0.5 vCPU, 1 GB RAM), port 4174; hibernation and automatic deployments off.
- Disk: 10 GB mounted at `/data`. Keep exactly one instance attached to this disk.
- Health checks: `/healthz` for liveness, `/readyz` for readiness.
- Admin: `<first admin's email>`. Password sign-in plus admin-provisioned personal links.
- DNS: the studio's CNAME to `to.sevalla.app`, DNS only, in Cloudflare's zone for the domain.
- TLS: Sevalla-managed certificate, active; its requested `_acme-challenge` TXT record is also in Cloudflare.
- Base price approved: $10/month compute + $3/month disk; builds, bandwidth, tax and API usage extra.

## Verification on October 21, 2026

- Deployed GitHub commit `562b085` (version 0.3.0). Initial deployment:
  `<id>`; restart verification:
  `<id>`. Both completed successfully.
- The custom domain is verified, has an active SSL certificate, and is the primary domain.
- HTTPS `/readyz` returned 200 with `ready: true` and data, disk and lock checks all `ok`.
- Unauthenticated API requests returned 401; a cross-origin login request returned 403.
- Admin-password sign-in succeeded; its session cookie is Secure and HttpOnly.
- Exactly one provisioned member: the first admin, `<first admin's email>`, Admin.
- After restarting the existing build, the same password worked and the admin record persisted.
- No Apify or AI runs were started, and no vendor API credentials were imported.
- Observed idle startup memory was about 110 MB; research workload capacity is unverified.

## Credentials and data

Production started with an empty disk and newly generated credentials. No local test data, passwords or API keys
were imported. The locally generated production credentials are in the ignored root `.env.production` file
(permissions 0600). Keep its encryption key and admin password in the company's password manager; never commit them.
API keys should be added separately in the production app's Settings.

The secrets are encrypted runtime-only Sevalla environment variables. The Docker image starts as root and the
app drops to `node` after reading them; the current Linux runtime uses that privilege drop to prevent its AI
subprocesses from reading its starting environment. Do not change the container to start as `node` without also
switching secrets to a root-only file or file descriptor (see `docs/web-deploy.md`).

For the first deployment of the image that includes the supervisor, change Sevalla's process start command to
`exec node /app/scripts/backup-supervisor.cjs`. This lets the supervisor receive Sevalla's shutdown signal.
The launcher and web code then come from the same image. The supervisor
prepares disk ownership, takes and verifies a pre-start backup, then starts `scripts/studio-web.cjs`. The app drops
to `node` as before. After verifying deployment, remove the obsolete `GT_BACKUP_LAUNCHER_B64` variable. Keep the
other `GT_BACKUP_*` settings. To roll back to an image built before this change, restore its original process command
and encoded launcher from the previous release first.

Leave `STUDIO_AI_CONCURRENCY` unset for concurrent team use. AI providers apply their own rate limits. The separate `STUDIO_DAILY_AI_BUDGET_USD` setting controls daily spend when configured.
Personal links are bearer credentials: the admin should provision only `semrush.com` addresses. Password/link
mode does not verify company email ownership or enforce the SSO-only domain allowlist.

## Sign in with Google

People sign in with their Google account; the email must belong to someone in People & access. To turn it on:

1. In Google Cloud Console, in a project the company owns: **APIs & Services › OAuth consent screen**: **Internal** if
   everyone uses the company Google Workspace (otherwise **External**), app name *Golden Thread*, scopes `openid`,
   `email`, `profile`.
2. **Credentials › Create credentials › OAuth client ID › Web application**, with the authorized redirect URI
   `https://<production host>/api/auth/google/callback`.
3. In Sevalla, add `STUDIO_GOOGLE_CLIENT_ID` (the client ID) and `STUDIO_GOOGLE_CLIENT_SECRET` (encrypted, runtime
   only, like `STUDIO_PASSWORD`). `STUDIO_PUBLIC_ORIGIN` must be `https://<production host>`.
   Optionally `STUDIO_GOOGLE_ALLOWED_DOMAINS=semrush.com,searchengineland.com`. Restart.

The sign-in page then leads with **Sign in with Google**, keeps **Email me a sign-in link** for anyone without a
Google account (when email is on), and tucks the admin password under **Admin password**.

## Email (off until configured)

Sevalla blocks SMTP ports 25, 465 and 587 everywhere, and 2525 in Oracle Cloud regions (including this app’s Ashburn region). Use an HTTPS provider: Resend or Mailgun.

For the existing Mailgun account, set these encrypted runtime-only variables, then restart the existing build:

- `EMAIL_PROVIDER=mailgun`
- `EMAIL_FROM=Golden Thread <studio@<your domain>>`
- `MAILGUN_DOMAIN=searchengineland.com`
- `MAILGUN_REGION=us` (`eu` for a domain in Mailgun’s EU region)
- `MAILGUN_API_KEY`: a domain sending key, not an SMTP password
- `STUDIO_PUBLIC_ORIGIN=https://<production host>`

Mailgun uses HTTPS on port 443 with open/click tracking disabled for sign-in links. Keep the existing OnDMARC SPF/DMARC setup and Marketo records when verifying the sending domain. Never publish an extra SPF record. SMTP variables can remain unused when `EMAIL_PROVIDER=mailgun`.

The studio can email invites (each person's own one-time sign-in link, or how to sign in with Google), sign-in links
people ask for on the sign-in page, and tell admins when someone signs in for the first
time. It sends nothing until `EMAIL_PROVIDER` is set; see [docs/web-deploy.md](../../docs/web-deploy.md#email). To
turn it on, add these as Sevalla environment variables (the key or password as an encrypted runtime-only variable,
like `STUDIO_PASSWORD`; the server removes it from its environment at start), then deploy or restart:

| Variable | Resend | Any SMTP service |
| --- | --- | --- |
| `EMAIL_PROVIDER` | `resend` | `smtp` |
| `EMAIL_FROM` | e.g. `Golden Thread <studio@<your domain>>`, on a domain verified with the service | same |
| `RESEND_API_KEY` | the API key (secret) | — |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` | — | from the service, e.g. `smtp.sendgrid.net`, `587`, `apikey` |
| `SMTP_PASSWORD` | — | the SMTP password or API key (secret) |
| `STUDIO_PUBLIC_ORIGIN` | `https://<production host>`, if not already set (the first-sign-in email links to it) | same |

Verifying the sender's domain means adding the service's DNS records (SPF/DKIM) to the `searchengineland.com` zone
in Cloudflare. To check the emails first without an account, set `EMAIL_PROVIDER=preview`: each email is written to
`/data/email-preview/` as an `.eml` file instead of being sent. Those files contain real sign-in links; delete the
folder and switch preview off afterwards. Look for `email-sent`, `email-failed` and `email-not-ready` in the logs.

## Updates

Check the running studio's `/readyz` before using **Deploy now**. Wait for `checks.paidWork` to read `idle`. On an older image or a response with `unknown`, check Activity and the running instance logs and coordinate a quiet window. Confirm that the platform's SIGTERM grace period exceeds `STUDIO_DRAIN_SECONDS` by at least five seconds. See [Stopping and updating](../../docs/web-deploy.md#stopping-and-updating).

Open **Deployments → Deploy now**, select `main`, and leave **Skip building (restart latest)** off. The startup
command requires the new image. The public-Git source does not support
automatic deployments from Git pushes; that requires a connected private-Git integration. The MCP connection
can trigger and inspect deployments manually.

The supervisor automatically takes a pre-start backup while the studio is stopped, before the new app process
opens the data folder. It verifies that backup before starting the app. If backup storage is unavailable or the
backup fails verification, startup fails; fix the backup problem before retrying. Reuse the existing disk,
secrets and backup configuration, with the image's process command above. Allow running work to drain when replacing
the instance. Unexpired sessions persist on the existing disk. Check `/readyz`, sign-in, saved settings
and People after deployment.

Keep the last working image/commit. A rollback that changes the stored-data format may also require restoring
the corresponding backup. Never delete the disk when replacing a container or deployment.

## Encrypted off-host backups

- Bucket: **Golden Thread Backups**, `<bucket name>`, ID `<id>`.
- Private Sevalla object storage in Eastern North America; public access is off.
- Nightly at **2 a.m. America/Los_Angeles**; on the spring DST day when 2 a.m. does not exist, it runs at 3 a.m.
- Retains the newest **14 verified daily archives**, plus **3 verified pre-start/manual deployment archives**.
- A backup runs in the same container as the app; there is no separately billed worker or cron process.
- Runs the app's `studio-backup.cjs`, encrypts the archive with AES-256-GCM, uploads it over HTTPS, downloads it
  again, compares SHA-256, decrypts it, and actually restores it into an isolated temporary folder. Live data is
  never replaced by verification. The launcher writes a `.verified.json` receipt beside a `golden-thread/v2/`
  archive only after it passes. Retention counts archives with those receipts. Older `v1` backups and uploads left
  without a receipt are preserved for manual review and still count against the storage budget.
- Nightly backups are live copies that must settle. They are not strict filesystem snapshots. Pre-start backups
  are taken with no running studio process. No backup contains the studio encryption key or backup storage keys.
- Temporary archive and recovery files are deleted after each attempt. Insufficient scratch-disk space,
  unsettled files, damaged JSON and archives exceeding the 5-GiB single-upload limit cause a logged failure.
- Failed nightly attempts retry every 15 minutes after 2 a.m.; `backup-failed` is logged at error level.
  Logs are the failure signal; no email, Slack notification or external monitor is configured.

### Budget guard

At the listed $0.02/GB/month storage rate, the supervisor refuses an upload if total bucket objects plus the
new encrypted archive would exceed **95 GB** (about $1.90/month of storage), leaving a margin below the approved
$2/month storage budget. This is an application guard, not a Sevalla billing cap. Taxes and other charges are
separate. Do not put unrelated objects in this bucket or change storage pricing without revisiting the guard.
If full backups grow too large to retain 14 days within this limit, backups fail visibly in the logs rather
than deleting extra recovery points or exceeding the guard. Revisit retention or budget then.

### Credentials

The `GT_BACKUP_*` runtime-only Sevalla variables hold the storage endpoint, bucket, bucket-scoped access keys,
archive-encryption key and launcher bundle. The supervisor runs as root, writes its configuration to a root-only
directory, and strips **all** `GT_BACKUP_*` variables before spawning the web process. Do not run this supervisor
as `node` or move its configuration into `/data`.

The archive-encryption key is also saved in the ignored local `.env.production.backups` file (0600).
Save it in the company password manager alongside the separate `STUDIO_SECRET_KEY` from `.env.production`.
Both are required for full recovery: the backup key opens an archive, and the studio key decrypts the API keys
inside the restored data. Neither key should be put in the object-storage bucket.

### Manual verification and maintenance

Installed and verified on October 21, 2026. Deployment `<id>`
completed successfully. The production launcher's SHA-256 matches the local source:
`ef463b4dcabe485e1d57d51cb78b8a96cdd4b55546e08dd3fee9208ec9789c36`.
The initial daily-path backup and pre-start backups each uploaded, downloaded, decrypted and restored all
7 production files successfully. Credential isolation was tested as UID 1000: the web user could read neither
the root-only backup configuration nor the supervisor's environment. HTTPS readiness and admin sign-in were
checked again after deployment. The first scheduled overnight execution is October 22 at 2 a.m. Pacific;
the daily path was exercised manually during installation.

In Sevalla's root web terminal, or through the MCP process-exec operation:

```sh
# Extra deployment backup, including upload/download/decrypt/isolated-restore checks.
node /app/scripts/backup-supervisor.cjs --once

# Manually exercise the daily backup path (counts toward the 14 daily archives).
node /app/scripts/backup-supervisor.cjs --once --daily

# Last successful backup receipt; contains no credentials.
cat /run/golden-thread-backups/last-success.json
```

The launcher source is `deploy/sevalla/backup-supervisor.cjs`. Run its tests with
`npm test -- deploy/sevalla/backup-supervisor.test.mjs`. Changes ship in the next web image.

### Disaster recovery

1. Download the selected encrypted `.tar.gz.enc` object from the private bucket.
2. Recover the archive-encryption key and the original `STUDIO_SECRET_KEY` from the password manager.
3. Use the supervisor's exported `decrypt(source, target, key)` function to produce a `.tar.gz` archive.
4. With a compatible app checkout, use `scripts/studio-restore.cjs --from <archive> --data <spare-folder>` to
   validate it. Restore with `--yes` into an isolated replacement folder first and inspect People and settings.
5. Stop the production studio, restore to its disk using the documented procedure in `docs/web-deploy.md`,
   and start with the original studio encryption key. Never restore over a running studio.
6. Review People: members and link revocations made after the backup will not be reflected. Revoke or replace
   links as necessary before reopening access. Run a separate restore drill quarterly.
