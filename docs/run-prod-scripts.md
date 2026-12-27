# Running `seed:demo` and `set-password` against Neon production (Windows PowerShell)

Both scripts read inputs from environment variables set **only for the
duration of this PowerShell session**. Nothing is written to a file, to
the repo, or to your command history (PSReadLine).

Run them from `backend/`.

## Prerequisites

- You have the Neon production connection details to hand (host, port,
  user, password, database).
- You have **not** set `ALLOW_PROD_SEED`. Leave it unset — `seed:demo`
  does not need it, and the destructive `seed` must not run here.
- You have a long, randomly generated new password ready for Grafton
  Dental (at least 16 chars). Do not reuse the old README one.

## One-time: turn off command history for this window

So Neon credentials and the new password don't end up in
`%APPDATA%\Microsoft\Windows\PowerShell\PSReadLine\ConsoleHost_history.txt`.

```powershell
Set-PSReadLineOption -HistorySaveStyle SaveNothing
```

## Step 1 — Prompt for every secret

`Read-Host -AsSecureString` reads without echoing and keeps the value out
of history. `[System.Net.NetworkCredential]` unwraps the SecureString
only inside this process, in memory.

```powershell
$dbHostSecure = Read-Host -AsSecureString "Neon DB host (e.g. ep-xxx.eu-west-2.aws.neon.tech)"
$dbUserSecure = Read-Host -AsSecureString "Neon DB user"
$dbPassSecure = Read-Host -AsSecureString "Neon DB password"
$dbNameSecure = Read-Host -AsSecureString "Neon DB name"
$newPassSecure = Read-Host -AsSecureString "NEW password for grafton-dental (16+ chars)"

$env:DB_HOST     = [System.Net.NetworkCredential]::new('', $dbHostSecure).Password
$env:DB_PORT     = '5432'
$env:DB_USER     = [System.Net.NetworkCredential]::new('', $dbUserSecure).Password
$env:DB_PASSWORD = [System.Net.NetworkCredential]::new('', $dbPassSecure).Password
$env:DB_NAME     = [System.Net.NetworkCredential]::new('', $dbNameSecure).Password
$env:NODE_ENV    = 'production'
```

## Step 2 — Create the demo clinic (idempotent, safe to run twice)

```powershell
npm run seed:demo
```

Expected output: `Demo clinic created.` on first run; `Demo clinic
already present; leaving it untouched.` on subsequent runs. The script
truncates nothing.

## Step 3 — Change the Grafton Dental password

```powershell
$env:CLINIC_SLUG = 'grafton-dental'
$env:NEW_PASSWORD = [System.Net.NetworkCredential]::new('', $newPassSecure).Password

npm run seed:set-password
```

Expected output: `Updated password for clinic with slug grafton-dental`.
The password itself is never printed.

## Step 4 — Clear the environment variables

So nothing persists if you accidentally leave this window open or pipe
output to a tool.

```powershell
Remove-Item Env:DB_HOST, Env:DB_USER, Env:DB_PASSWORD, Env:DB_NAME, `
            Env:CLINIC_SLUG, Env:NEW_PASSWORD, Env:NODE_ENV
```

Close the PowerShell window to be sure.

## Step 5 — Verify, but don't log in with the old password

- `GET https://receptionist-ai-sage.vercel.app/book/demo-clinic` should
  now render the demo booking page (two services, two practitioners).
- `POST https://receptionist-tau-nine.vercel.app/public/demo/chat` with
  `{ "message": "hello" }` should return 200 once
  `UPSTASH_REDIS_REST_URL` / `_TOKEN` are set in Vercel. Until then it
  returns 503 by design.
- Sign in at `/login` with slug `grafton-dental` and the NEW password.
  Do not test the old one — the old one was published in README history
  and testing it would log an attempt against a known-leaked credential.

## Safety notes

- Nothing in this doc contains credentials. Values live only in the
  running PowerShell session.
- `seed:set-password` reads `NEW_PASSWORD` from env only (not `argv`),
  so it cannot be captured by `ps` / Task Manager command-line view.
- `set-password` logs the slug only. The password never appears in the
  Nest logger output.
- If you want extra belt-and-braces, run these commands inside
  `Start-Transcript -Path NUL` to suppress any terminal recording.
