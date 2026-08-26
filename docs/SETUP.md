# Setup

Getting AI FieldOps running on your own machine, assuming nothing. Written for
Windows with Docker Desktop, because that is the environment this project is
developed in; macOS and Linux notes are at the end.

There are five steps and they take about ten minutes, most of which is waiting
for downloads.

---

## What you need first

**Node.js 20.11 or newer.** Check by opening PowerShell and running:

```powershell
node --version
```

If that prints an error or a version below `v20.11.0`, install the LTS build from
<https://nodejs.org> and reopen PowerShell afterwards. (A new terminal is needed
because the installer changes your `PATH`, and open terminals do not notice.)

**Docker Desktop.** Check with:

```powershell
docker --version
docker compose version
```

Both should print a version. If you get `docker : The term 'docker' is not
recognized`, Docker Desktop is either not installed or not running — see
[Docker, from zero](#docker-from-zero) below.

---

## Docker, from zero

Skip this section if `docker compose version` already worked.

Docker runs the two pieces of infrastructure this app needs — PostgreSQL (the
database) and Redis (used for rate limiting and background jobs) — inside
isolated containers. You never install Postgres or Redis yourself, and when you
are done you can delete everything with one command. That is the entire reason
it is here.

1. **Start Docker Desktop.** Press the Windows key, type `Docker Desktop`, press
   Enter. The first launch takes a minute or two and may ask to install or update
   WSL 2 (Windows Subsystem for Linux) — accept, and restart if it asks you to.
2. **Wait for the whale.** The Docker icon in the system tray (bottom-right,
   possibly behind the `^` arrow) stops animating and its tooltip reads
   *Docker Desktop is running*. Nothing below will work until it does.
3. **Leave it running** while you develop. It can be quit like any other app when
   you are finished; your data survives in named volumes.

You do not need a Docker account, and you never need to type anything into the
Docker Desktop window. Everything in this project is driven from the terminal by
`docker compose`, which reads `docker-compose.yml` at the repository root.

The four commands worth knowing:

| Command | What it does |
| --- | --- |
| `docker compose up -d` | Start Postgres and Redis in the background |
| `docker compose ps` | Show both containers and whether they are `healthy` |
| `docker compose down` | Stop them. **Data is kept.** |
| `docker compose down -v` | Stop them and **delete all data** |

The last one is how you start over from an empty database. It is safe in
development and destructive anywhere else, which is why the `-v` is separate.

---

## Step 1 — Open a terminal in the project folder

In File Explorer, navigate to the project folder, click the address bar, type
`powershell`, and press Enter. That opens PowerShell already pointed at the right
directory. Confirm with:

```powershell
ls package.json
```

If that lists the file, you are in the right place. Every command in this guide
is run from here.

## Step 2 — Create your `.env` file

The app refuses to start without configuration, on purpose: booting with a
half-configured environment fails later and less clearly than refusing up front.

```powershell
Copy-Item .env.example .env
```

Then open `.env` in an editor (`notepad .env` will do) and replace the value of
`AUTH_SECRET` with a real random string. Generate one with:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Paste the output between the quotes. The other defaults in `.env.example` already
match `docker-compose.yml`, so nothing else needs changing to run locally.

Everything in `.env` is validated at boot by a schema in `src/lib/env/`. If you
mistype something you get a list of exactly which variables are wrong and why,
rather than a stack trace from deep inside the database driver.

`.env` is gitignored. It must never be committed.

## Step 3 — Start the infrastructure

```powershell
docker compose up -d
```

The first run downloads the Postgres and Redis images (roughly 150 MB, once
ever). Then check both are ready:

```powershell
docker compose ps
```

You want `healthy` in the STATUS column for `fieldops-postgres` and
`fieldops-redis`. `starting` means wait a few seconds and run it again.

## Step 4 — Install dependencies and set up the database

```powershell
npm install
npm run db:setup
```

`npm install` reads `package.json` and downloads the app's libraries into
`node_modules`. It prints warnings; that is normal.

`npm run db:setup` does three things in order: creates the database tables from
`prisma/schema.prisma`, applies the database-level constraints in
`prisma/sql/001_constraints.sql` that Prisma cannot express on its own, and loads
a realistic set of demo data so the screens have something to show.

## Step 5 — Run it

```powershell
npm run dev
```

Open <http://localhost:3000>. Press `Ctrl+C` in the terminal to stop.

---

## Verifying a change

Before committing anything, run the full gate:

```powershell
npm run verify
```

That is `typecheck`, then `lint`, then `test`, then `build`, and it must pass
clean. Individually:

| Command | Checks |
| --- | --- |
| `npm run typecheck` | TypeScript, strict mode, no emit |
| `npm run lint` | ESLint, zero warnings tolerated |
| `npm test` | Vitest unit tests |
| `npm run build` | A real production build |

Useful during development: `npm run test:watch` reruns affected tests as you
save, and `npm run db:studio` opens a browser table browser for the database.

---

## When something goes wrong

**`error during connect ... docker_engine` or `Cannot connect to the Docker
daemon`.** Docker Desktop is not running. Start it and wait for the tray icon to
settle.

**`Ports are not available: ... 5432` or `... 6379`.** Something else on your
machine already uses that port — usually a previously installed Postgres or
Redis. Either stop that service, or set `POSTGRES_PORT=5433` in `.env` and change
the port in `DATABASE_URL` to match. Both must agree.

**`Can't reach database server at localhost:5432`.** The containers are not
healthy yet, or `DATABASE_URL` does not match the credentials in
`docker-compose.yml`. Run `docker compose ps`, then compare the two files.

**`Invalid server environment configuration:`** followed by a bulleted list. That
is the env schema doing its job; each line names the variable and the problem.
Fix `.env` and rerun.

**`npm install` is extremely slow, or OneDrive syncs constantly.** This
repository lives inside a OneDrive folder, and `node_modules` contains tens of
thousands of small files that OneDrive will try to upload one by one. It is
harmless but slow. Pause syncing while you work: click the OneDrive cloud icon in
the tray, then *Pause syncing → 8 hours*. Nothing is lost — `node_modules` is
regenerable and is excluded from git.

**Migrations complain about drift, or you want a clean slate.**

```powershell
docker compose down -v
docker compose up -d
npm run db:setup
```

That deletes the database and rebuilds it from scratch.

---

## macOS and Linux

Identical, with two differences: install Docker Desktop (macOS) or Docker Engine
plus the Compose plugin (Linux), and use `cp .env.example .env` instead of
`Copy-Item`. On Linux, if `docker` needs `sudo`, add yourself to the `docker`
group and log out and in again.

---

## What is not needed yet

The AI features (Dify), outbound email (SMTP) and web push (VAPID keys) are all
optional and unset by default. The app detects that they are unconfigured and
disables those capabilities rather than failing or pretending to work. Each is
documented in `.env.example` and becomes relevant on the day it is built.
