# Deploying to a Contabo VPS

Prime School Hub runs in four places:

| What | Where |
| --- | --- |
| The app | A Contabo VPS, behind Nginx with HTTPS |
| The database | Neon (PostgreSQL), in its own production database |
| Profile photos and school logos | Cloudinary |
| SMS to parents, and account links to staff with only a phone | SwiftQom |
| Emails with account links | Resend |

The VPS only runs the app. It keeps no data of its own, so it can be rebuilt
at any time from GitHub and the steps below.

The app runs in **two places**, each with its own address:

| Where | What |
| --- | --- |
| `primeschoolhub.com`, on the Contabo VPS | Real production (this guide) |
| Vercel | Testing (since 2026-12-16; the DuckDNS testing server, `primeschool.duckdns.org`, is gone) |

Both use the same SwiftQom account. Production checks automatically whether
each SMS was delivered, a minute after sending; the testing deployment must
not, or the two would share SwiftQom's hourly request limit. On the **Vercel
testing deployment only**, set this in its environment variables and
redeploy:

```dotenv
SMS_DELIVERY_SWEEP="off"
```

A server with email set up also emails about Support messages left waiting 5
minutes: the user, or `SUPPORT_ALERT_EMAIL` (`lib/constants.ts`) for the
System Monitors. To stop that on the testing deployment, add:

```dotenv
SUPPORT_EMAILS="off"
```

Replace `ALL_CAPS` values with your own. Commands from section 6 onward are run
on the server.


## 1. Before you start

Have these ready:

- **The address:** `primeschoolhub.com`, with its DNS on Cloudflare, and the
  Cloudflare account it belongs to.
- **Accounts** on GitHub, Neon, Cloudinary, SwiftQom, Resend, Cloudflare and
  Contabo.
- **The email** you will sign in with as the first System Monitor.

### Put the code on GitHub

The server downloads the code from GitHub's `main` branch. The repository,
`ngogafidele/schools_management_system`, is **private**: the server can only
download it with a deploy key, set up in section 7. Everything the server
needs must be committed there, including every folder in
`prisma/migrations`. On your PC:

```bash
git status                # nothing important left uncommitted
git checkout main
git merge test            # or whichever branch holds the finished work
git push origin main
```

`.env` is never committed: it holds passwords and keys, and the server gets
its own in section 7.

## 2. Create the production database on Neon

Production needs its **own, empty** database. Do not copy the development
one: that would bring the demo schools and the seven demo accounts, whose
password `Password123!` is public, into production.

1. In the Neon console, create a **new project** for production, in region
   **AWS US East 2 (Ohio)**, the region this guide puts the server next to.
   (A new empty database inside your existing project also works. A normal
   branch of your development database does not: it starts as a copy.)
2. Open **Connect**, choose the **pooled** connection (the host name contains
   `-pooler`), and copy the connection string. It looks like
   `postgresql://USER:PASSWORD@ep-xxxx-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require`.
3. Keep it somewhere safe. It is the `DATABASE_URL` in section 7.

The tables are created later, by the app, in section 8.

Neon keeps a history of the database, so you can restore it to an earlier
moment (Neon console → **Restore**). How far back depends on your Neon plan.

## 3. Set up Cloudinary for production

Photos of real children should not sit beside test uploads, so use a
production environment of their own: in the Cloudinary console, create a new
**product environment** (or use a separate account).

From its **API Keys** page, copy:

- the **Cloud name**
- an **API key**
- its **API secret**

Nothing else needs setting up in Cloudinary. The app creates its folders
itself (`school_management/<school>/students`, `/staff`, and the school logo),
and resizes every image as it is uploaded.

## 4. Get the SwiftQom key and sender ID

From your SwiftQom account, get the **API key** and the **sender ID** the
messages go out under.

Both are required. Without a key, the app does not refuse to send: it only
writes messages to its log, reports them as sent, and still takes them from
the school's SMS balance. Nothing reaches a parent.

**SMS with links.** Account links to staff who have only a phone go by SMS,
and each one contains a link. In testing (2026-10-21), MTN's bulk-SMS gateway
blocked such an SMS after SwiftQom had accepted it ("Web Page Blocked!"). That
test link pointed at `localhost`, the likely trigger, so whether MTN lets
`https://primeschoolhub.com/...` links through is **not yet known**. Before
relying on SMS links, ask SwiftQom whether links in messages from your sender
ID are allowed on MTN and Airtel. Until then, the link is always shown on
screen to copy as well.

## 4a. Set up Resend for email

Account links (a new account's setup, a password reset) are emailed through
Resend, from `info@primeschoolhub.com`.

- The domain **primeschoolhub.com** is already verified in Resend (team
  `mngogafidele`, region Ireland), with its DKIM and SPF records in
  Cloudflare's DNS. Leave those records in place.
- Click and open tracking are off for the domain. Keep them off: tracking
  rewrites the link in every email. Do not create a "tracking subdomain".
- In that same Resend team, open **API Keys** → **Create API Key**, with
  permission **Sending access** and domain **primeschoolhub.com**. Name it for
  production and use it only on the server; your PC keeps its own key. A key
  made in another Resend team cannot send from this domain.

## 4b. Pindo, the backup SMS provider

Pindo (pindo.io) can send instead of SwiftQom when SwiftQom has trouble. A
System Monitor switches between them in **SMS Provider** on `/system`; nothing
switches by itself. Pindo is optional: without its two values the panel only
offers SwiftQom.

- **Token:** in Pindo's dashboard, profile icon → **Security**, copy the token.
  **Refresh** there makes a new one and stops the old one at once.
- **Sender ID:** `PindoTest` works for testing. For parents, request your own
  under **SMS → Configurations → Add sender ID**; Pindo reviews it.
- **Balance:** prepaid in USD by card (**Billing → Add Credit**, at least $5),
  about $0.01 a part. Pindo sends no low-balance warning.
- **Delivery reports:** make a secret on the server with
  `openssl rand -hex 32`, put it in `.env` as `PINDO_WEBHOOK_SECRET` (section
  7), and set Pindo's **SMS → Configurations → DLR SMS Webhook URL** to
  `https://primeschoolhub.com/api/webhooks/pindo/<that secret>`. Both servers
  share one Pindo account and one webhook URL, so point it at the deployment
  that matters (the Vercel testing deployment while trying it out, then
  production). The other deployment's Pindo messages are checked by its automatic delivery check
  instead, or by the Check button where that check is off.

## 4c. Sentry, error reports (optional)

Sentry tells you when something fails on the site, before a school calls. It is
off unless `NEXT_PUBLIC_SENTRY_DSN` is set, so leaving it out changes nothing.

- The project already exists: **prime-school-hub** in the organization
  **ngoga-o1**, on Sentry's EU servers
  (https://ngoga-o1.sentry.io/settings/projects/prime-school-hub/). Its DSN is
  on the project's **Client Keys (DSN)** page. The DSN only sends reports; it
  cannot read them, so it is not a secret.
- Optional: so that errors in the browser show the source rather than the
  built code, make an **Organization Token** (Settings → Developer Settings →
  Organization Tokens) and put it in `.env` as `SENTRY_AUTH_TOKEN`. It is a
  secret: keep it only in the server's `.env`. Without it everything else
  works.
- Production and the Vercel testing deployment report to the same project.
  `NEXT_PUBLIC_SENTRY_ENVIRONMENT` keeps them apart: `production` here,
  `testing` on Vercel.
- No names, emails, phone numbers, cookies, request bodies or query strings
  are sent, and account-link tokens are taken out of every address
  (`lib/sentry-scrub.ts`).

## 5. Order the VPS and point the domain

- Contabo: **Cloud VPS 10**, **Ubuntu 24.04**, region **United States (East)**.
  Every page runs several database queries, so the server must be close to
  Neon's us-east-2.
- Point `primeschoolhub.com` at the server: in Cloudflare, open the
  **primeschoolhub.com** domain → **DNS** → **Records**, and add these three:

  | Type | Name | Content |
  | --- | --- | --- |
  | A | `@` | `SERVER_IP`, the VPS's IP address from Contabo's welcome email |
  | AAAA | `@` | the VPS's IPv6 address, from the Contabo control panel |
  | CNAME | `www` | `primeschoolhub.com` |

- Set **all three** to **DNS only** (grey cloud), not **Proxied** (orange
  cloud). When proxied, Cloudflare hides the server's address and stands in
  front of it, but this server makes its own HTTPS certificate with Certbot
  (section 9), and that is the one that must be in use.
- Check it from your PC: `nslookup primeschoolhub.com` should answer with
  `SERVER_IP`. It usually works within minutes. HTTPS in section 9 needs it.
  If it answers with some other address, a record is still set to Proxied.
- A Contabo VPS keeps the same IP address, so this is done once. Only if the
  server is ever replaced with a new IP do the records need updating again.

## 6. Set up the server

### If Claude Code helps on the server

Claude Code is installed on the server. Before you start it, make it ask
for your permission before it runs **any** command. Type this yourself; do
not have Claude Code do it:

```bash
ssh root@SERVER_IP
mkdir -p /etc/claude-code
tee /etc/claude-code/managed-settings.json > /dev/null <<'EOF'
{
  "permissions": {
    "defaultMode": "default",
    "ask": ["Bash"],
    "disableBypassPermissionsMode": "disable"
  }
}
EOF
```

- The file sits in `/etc`, so it applies to every user on the server, root
  and `ngoga` alike, and Claude Code cannot change it.
- `"ask": ["Bash"]` makes every command wait for your answer, even ones you
  earlier answered with "don't ask again".
- `disableBypassPermissionsMode` stops Claude Code from being started in a
  mode that skips the questions.

Start Claude Code (`claude`) and type `/permissions`: `Bash` should be listed
under **Ask**. Read each command before you approve it, and never paste
passwords or keys into the chat; type them into `.env` yourself (section 7).

The app runs as `ngoga`, the user that already exists on the server. Log in
as root, update the system, make sure `ngoga` has admin rights, allow only
the web and SSH ports, and install Node.js 24, Git, Nginx (the web server)
and Certbot (free HTTPS certificates).

```bash
ssh root@SERVER_IP
apt update && apt -y full-upgrade              # install the latest updates
timedatectl set-timezone Africa/Kigali         # logs show Kigali time

usermod -aG sudo ngoga                         # admin rights for ngoga (harmless if it has them already)

ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable   # firewall: SSH, HTTP, HTTPS only

curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt -y install nodejs git nginx build-essential certbot python3-certbot-nginx
```

From now on, log in as `ngoga`: `ssh ngoga@SERVER_IP`. If that still asks
for a password and you would rather use your SSH key, run
`ssh-copy-id ngoga@SERVER_IP` once from your PC.

## 7. Get the code and configure it

The repository is private, so the server needs a deploy key before it can
download the code. Create one and print it:

```bash
ssh-keygen -t ed25519 -C "primeschool-server" -f ~/.ssh/github_deploy -N ""
cat ~/.ssh/github_deploy.pub
```

On GitHub, open the repository → **Settings** → **Deploy keys** → **Add
deploy key**, paste the printed line, and leave **Allow write access**
unticked: the server only reads the code. Then tell SSH to use that key for
GitHub, and download the code:

```bash
printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n' >> ~/.ssh/config
ssh -T git@github.com          # answer "yes"; GitHub replies that you have read access

git clone git@github.com:ngogafidele/schools_management_system.git ~/app
cd ~/app
git checkout main
nano .env
```

Put this in `.env`, with the values from sections 2 to 4a:

```dotenv
# Neon: the pooled connection string of the PRODUCTION database (section 2)
DATABASE_URL="NEON_PRODUCTION_CONNECTION_STRING"

# The site's public address, and a new secret that signs sign-in sessions.
# Make the secret on the server with: openssl rand -base64 32
NEXTAUTH_URL="https://primeschoolhub.com"
NEXTAUTH_SECRET="A_NEW_RANDOM_SECRET"

# Cloudinary: the production environment (section 3)
NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME="CLOUD_NAME"
CLOUDINARY_API_KEY="API_KEY"
CLOUDINARY_API_SECRET="API_SECRET"

# SwiftQom: SMS to parents, and account links by SMS (section 4)
SWIFTQOM_API_KEY="SWIFTQOM_KEY"
SWIFTQOM_SENDER_ID="SENDER_ID"

# Pindo: the backup SMS provider, optional (section 4b)
PINDO_API_TOKEN="PINDO_TOKEN"
PINDO_SENDER_ID="SENDER_ID"
# Make it on the server with: openssl rand -hex 32
PINDO_WEBHOOK_SECRET="A_NEW_RANDOM_SECRET"

# Signs the phone app's sign-in tokens (/api/mobile/v1). Without it the website
# works as before and the phone API answers "not switched on". Use a different
# value on testing and production. Make it on the server with: openssl rand -base64 32
MOBILE_TOKEN_SECRET="A_NEW_RANDOM_SECRET"

# Locks the account links that System Monitors can view until they are used.
# Make it on the server with: openssl rand -base64 32
SETUP_LINK_KEY="A_NEW_RANDOM_KEY"

# Resend: account links by email (section 4a). The angle brackets matter.
RESEND_API_KEY="RESEND_PRODUCTION_SENDING_KEY"
EMAIL_FROM="Prime School Hub <info@primeschoolhub.com>"

# Sentry: error reports, optional (section 4c). On the Vercel testing deployment the
# environment is "testing". The token is optional and only used by the build.
NEXT_PUBLIC_SENTRY_DSN="SENTRY_DSN"
NEXT_PUBLIC_SENTRY_ENVIRONMENT="production"
SENTRY_AUTH_TOKEN="SENTRY_ORGANIZATION_TOKEN"
```

```bash
chmod 600 .env       # only ngoga can read the secrets
```

Notes:

- Use a **new** `NEXTAUTH_SECRET`, not the one from your PC.
- Sign-in only works properly on the address `NEXTAUTH_URL` names. Changing
  it needs only `sudo systemctl restart school`, not a rebuild.
- `NEXTAUTH_URL` is also the address inside every account link, emailed or
  texted. It must be exactly `https://primeschoolhub.com`.
- Make a **new** `SETUP_LINK_KEY` on the server; never copy your PC's. If it
  is lost or changed, links already sent keep working, but System Monitors
  can no longer view them under System links and must issue new ones.
  Without it, links are still issued but can never be viewed again.
- Without `RESEND_API_KEY` and `EMAIL_FROM`, production sends no email: every
  dialog says the link was not emailed and shows it to copy instead.
- `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` is written into the app when it is
  built. If you change it later, rebuild (section 8) for it to take effect.
- So are `NEXT_PUBLIC_SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_ENVIRONMENT`:
  setting or changing them needs a rebuild, not only a restart.

## 8. Install, create the tables, build

```bash
npm ci                         # install the exact package versions in package-lock.json
npx prisma migrate deploy      # create every table in the empty Neon database
npx prisma migrate status      # should end with "Database schema is up to date!"
npm run build                  # build the production version of the app
```

Check that the SMS key and sender ID work. This sends nothing and costs
nothing:

```bash
node scripts/check-swiftqom.mts
```

Do **not** run `npx prisma db seed` in production. It creates demo schools
and demo accounts with a public password.

### The first System Monitor

The System Monitor is the account that creates schools. Make the first one
from the command line, with your own email and name:

```bash
node scripts/create-monitor.mts YOUR_EMAIL "Your Full Name"
```

It prints a **temporary password, once**. Copy it now. You choose your own
password the first time you sign in. (This script is the one place that still
issues a temporary password. Every other new account gets an account link.)

More System Monitors are added later from the app itself (section 10), not
with this script.

## 9. Run the app as a service

A systemd service starts the app when the server boots and restarts it if it
crashes. The app listens only inside the server; Nginx passes visitors to it.

```bash
sudo nano /etc/systemd/system/school.service
```

```ini
[Unit]
Description=Prime School Hub
After=network-online.target

[Service]
User=ngoga
WorkingDirectory=/home/ngoga/app
Environment=NODE_ENV=production
Environment=TZ=Africa/Kigali
ExecStart=/usr/bin/node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload            # load the new service file
sudo systemctl enable --now school      # start it now and on every boot
```

### Nginx and HTTPS

Nginx receives visitors on `primeschoolhub.com` and `www.primeschoolhub.com`
and passes them to the app. `client_max_body_size` lets the Excel import and
photo uploads through.

```bash
sudo nano /etc/nginx/sites-available/primeschoolhub
```

```nginx
server {
    listen 80;
    server_name primeschoolhub.com www.primeschoolhub.com;
    client_max_body_size 10m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/primeschoolhub /etc/nginx/sites-enabled/   # turn the site on
sudo rm -f /etc/nginx/sites-enabled/default                                      # remove Nginx's welcome page
sudo nginx -t && sudo systemctl reload nginx                                     # check the config, then apply it
sudo certbot --nginx -d primeschoolhub.com -d www.primeschoolhub.com --redirect  # free HTTPS certificate; renews itself
```

Both names must already point at the server (section 5) for Certbot to
succeed. Certbot asks for an email address for renewal notices; use one you
read.

Certbot adds an HTTPS `server` block (`listen 443 ssl`) to the file. Send
`www` on to the bare address there, so everyone signs in on the one address
`NEXTAUTH_URL` names:

```bash
sudo nano /etc/nginx/sites-available/primeschoolhub
```

In the block with `listen 443 ssl`, add this line just after
`client_max_body_size 10m;`:

```nginx
    if ($host = www.primeschoolhub.com) { return 301 https://primeschoolhub.com$request_uri; }
```

```bash
sudo nginx -t && sudo systemctl reload nginx     # check the config, then apply it
```

## 10. First sign-in and checks

1. Open `https://primeschoolhub.com/login` and sign in with your email (in
   the "Username or email" field) and the temporary password. Choose your own
   password when asked. `https://www.primeschoolhub.com` should land on
   `https://primeschoolhub.com`.
2. You land on the System Monitor's page. To add another System Monitor, use
   **Add System Monitor** in the System Monitors panel. A new monitor needs an
   email: their link is emailed to them.
3. **Create School** for the first real school. It also creates the school's
   first administrator, with an email, a Rwandan mobile, or both. They get an
   **account link**: emailed when there is an email, otherwise texted. The
   dialog says which, and always shows the link to copy too. Opening it, they
   choose a **username** and a password, and sign in with the username from
   then on.
4. Check email: the dialog should say "Emailed to …", and the email should
   arrive from Prime School Hub `<info@primeschoolhub.com>` (look in Spam the
   first few times). Its button should point straight at
   `https://primeschoolhub.com/set-password/...`.
5. Check Cloudinary: open the school's dashboard and set its logo. It should
   appear in the header, and in the Cloudinary console under
   `school_management`.
6. Give the school SMS with **Allocate SMS**. A new school starts with none,
   so an administrator with only a phone is **not** texted when the school is
   created. After allocating, press **Send again** on their row under
   **System links**.
7. **System links** lists every account link not yet used, with **Copy**,
   **Send again** and **New link**. Links work once and expire after 72
   hours.
8. Import the students with **Import Excel** (Students → List, or a class
   page). Only System Monitors can import.

## 11. Deploying updates

After pushing new code to GitHub's `main` branch, run this on the server:

```bash
cd ~/app
git pull                         # get the new code
npm ci                           # install any new packages
npx prisma migrate deploy        # apply any new database changes
npm run build                    # rebuild
sudo systemctl restart school    # switch to the new version
```

The site may be slow or unavailable for a minute while it builds, so deploy
outside school hours.

**A database change can delete data.** Most updates only add tables or
columns, but some change existing data on purpose: for example,
`single_name_and_parents` combined first, middle and last names into one and
removed guardian emails and relationships. Before an update that includes a
new folder in `prisma/migrations`, read its `migration.sql`, and make a
restore point first (Neon console → **Branches** → create a branch of
production, named for the date). Delete that branch once the update is
confirmed working.

### The account-links update (October 2026)

This update replaces temporary passwords with account links, adds usernames,
and sends links by email and SMS. Before pulling it:

1. **Add the three new values to the server's `.env`** (section 7):
   `SETUP_LINK_KEY` (made on the server with `openssl rand -base64 32`),
   `RESEND_API_KEY` (the production sending key, section 4a) and
   `EMAIL_FROM`. Then `chmod 600 .env` again.
2. **Make a Neon restore point.** It brings these new migrations, plus any
   earlier ones the server has not applied yet (`npx prisma migrate status`
   on the server lists them all before you start). Read each
   `migration.sql` first:

   | Migration | What it does |
   | --- | --- |
   | `add_account_links` | A new table of account links. Adds only. |
   | `usernames_and_account_phone` | Adds `username` and `phone` to accounts and makes `email` optional. No existing account changes. |
   | `add_account_link_emails` | A new table recording each emailed link. Adds only. |
   | `account_link_sms` | Changes the SMS table: a message's student becomes optional, and every existing SMS gets a copy of its school filled in before a new rule is added. Existing messages keep their meaning. |
   | `more_staff_positions` | Adds the staff positions DOS, Matron and Patron. Adds only. |

   `account_link_sms` is the one that changes existing rows. If
   `migrate deploy` stops on it, nothing from that migration is applied:
   restore from the branch and ask before retrying.
3. Pull, install, migrate, build and restart as above.

After it, everyone who already has an account signs in exactly as before,
with their email. Only accounts made from now on choose a username.

## 12. Things to know

- **Never** run `npx prisma db seed` against production.
- **Never** point your PC's `.env` at the production database. Your PC's test
  scripts write to whichever database `.env` names.
- **Logs:** `journalctl -u school -n 100` shows the app's last 100 lines.
- **Restart:** `sudo systemctl restart school`.
- **Errors:** with Sentry set up (section 4c), failures show up at
  https://ngoga-o1.sentry.io/issues/ — filter by environment to tell
  production from testing. The logs above still hold everything.
- **Occasional database blips:** Neon sometimes drops a connection
  (`Connection terminated unexpectedly` in the logs). A page that fails once
  and works on reload is usually this, not a bug.
- **Changing a setting** in `.env`: restart the app. A change to
  `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` needs `npm run build` first.
- **Signing in:** accounts made before October 2026 sign in with their email.
  Accounts made since then sign in with the username they chose on their link;
  their email no longer signs them in.
- **"Texted" is not "arrived".** An SMS shown as texted was accepted by
  SwiftQom; the phone network can still refuse it (see section 4). If someone
  says their link never came, copy it from **System links** and pass it on.
