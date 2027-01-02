# VibeLMS VPS Deployment Runbook (Ubuntu 22.04 · 3 vCPU · 6 GB RAM · 60 GB NVMe)

## 1. Initial VPS Setup (run once as root/sudo)
```bash
# Update & install basics
sudo apt update && sudo apt upgrade -y
sudo apt install -y ufw curl git sqlite3 fail2ban

# Add 2 GB swap safety buffer
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Firewall: only SSH, HTTP, HTTPS (TCP + UDP for HTTP/3 QUIC)
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw enable

# Install Docker Engine + Compose plugin
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker "$USER"
```

## 2. Clone & Configure VibeLMS
```bash
sudo mkdir -p /opt/vibelms && sudo chown "$USER:$USER" /opt/vibelms
git clone https://github.com/<your-org>/<your-repo>.git /opt/vibelms
cd /opt/vibelms

cp .env.example .env
# Edit .env: set DOMAIN, APP_URL, SMTP_*, optional DRIVE_ENCRYPTION_KEY, and VIBELMS_IMAGE=ghcr.io/<your-org>/<your-repo>:main
nano .env

# Start Caddy (200m) + VibeLMS (4200m, Kokoro-82M TTS + Phonon ASR) + Gotenberg (768m)
# Entrypoint adjusts ./data & ./backups ownership for non-root `node` (UID 1000),
# takes an atomic pre-migrate SQLite snapshot, and runs `prisma migrate deploy` automatically.
docker compose up -d
```

## 3. Initial Production Security Checklist
1. Open `https://<your-domain>/setup` to create your initial Administrator account (locked automatically once the first user exists).
2. Set `APP_URL` and `DOMAIN` in `.env` so OAuth callbacks, CSRF origin checks, and verification/reset emails always resolve to your canonical HTTPS origin.
3. **Encryption key backup (critical if using Google Drive):** Set a dedicated 32+ character `DRIVE_ENCRYPTION_KEY` in `.env` (and keep a secure off-host copy). If omitted, VibeLMS auto-generates a 32-byte key at `./data/.secret-key` (`0600`) — **you must include `./data/.secret-key` in your off-host backups** so stored Google Drive OAuth credentials remain decryptable after disaster recovery.
4. Configure SMTP in `.env` and email verification mode (`off` / `soft` / `strict`) + self-registration policy in `/admin` → **LMS Controls**.
5. Confirm `https://<your-domain>/api/health` returns `{"ok":true,"db":"ok"}` publicly (detailed version, uptime, and disk diagnostics are returned only to signed-in Administrators) and verify `docker compose ps` shows `vibelms-app`, `vibelms-gotenberg`, and `vibelms-caddy` healthy.

## 4. Nightly Backups, Off-Host Encrypted Sync & Restore Verification (cron)
`scripts/backup-db.sh` executes `sqlite3 -cmd ".timeout 10000"` inside the running `app` container (matching non-root `node` WAL permissions) using atomic `.tmp` + `mv` writes, then compresses and prunes expired sessions/auth tokens.

```bash
crontab -e
# Run every night at 03:00 UTC (keeps 14 days locally + off-host sync if enabled)
0 3 * * * /opt/vibelms/scripts/backup-db.sh >> /var/log/vibelms-backup.log 2>&1

# Monthly restore drill on the 1st of each month at 04:00 UTC (restores to isolated temp dir + checks integrity)
0 4 1 * * /opt/vibelms/scripts/verify-backup-restore.sh --from-remote >> /var/log/vibelms-restore-verify.log 2>&1
```

### Off-Host Encrypted Sync (`BACKUP_OFFHOST_ENABLED=true`)
Set these variables in `/opt/vibelms/.env` (or export them in cron) to enable automatic off-host sync after each local snapshot:
- `BACKUP_OFFHOST_ENABLED="true"`
- `RCLONE_REMOTE="r2-crypt:vibelms-backups"` (recommended: an `rclone crypt` remote wrapping S3/R2/B2 so database dumps, secret key, and uploads are encrypted client-side before leaving the VPS)
- `BACKUP_ENCRYPT_PASSPHRASE_FILE="/etc/vibelms/backup-passphrase"` (optional `chmod 600` passphrase file; when set, `backup-db.sh` encrypts `*.db.gz` and `data/.secret-key` with `gpg --symmetric --cipher-algo AES256` before upload—useful when targeting a plain non-`crypt` remote)

When enabled, `backup-db.sh` syncs:
1. `/opt/vibelms/backups/*.db.gz` (or `.gpg` if `BACKUP_ENCRYPT_PASSPHRASE_FILE` is set) → `${RCLONE_REMOTE}/db/`
2. `/opt/vibelms/data/.secret-key` (skipped only when missing and `DRIVE_ENCRYPTION_KEY` is externalized) → `${RCLONE_REMOTE}/secrets/`
3. `/opt/vibelms/data/uploads/` → `${RCLONE_REMOTE}/uploads/` (excluding regenerable `tts/**`, `previews/**`, `.tmp/**`, and `.drive-sessions/**`)

### Setting up an `rclone crypt` remote
```bash
# 1. Configure base object-storage remote (e.g., Cloudflare R2 / S3 as `r2`)
rclone config
# 2. Wrap it with a `crypt` remote named `r2-crypt` pointing to `r2:vibelms-backups-enc`
#    with filename/directory encryption enabled and a strong password + salt stored in a password manager.
```

### Disaster Recovery: `data/.secret-key` vs `DRIVE_ENCRYPTION_KEY`
- If `DRIVE_ENCRYPTION_KEY` was set in `.env`, restore that exact `.env` value on the new host.
- Otherwise, VibeLMS encrypted stored Google Drive OAuth tokens using `./data/.secret-key`. Restore `.secret-key` from `${RCLONE_REMOTE}/secrets/` (decrypting `.secret-key.gpg` with `BACKUP_ENCRYPT_PASSPHRASE_FILE` if applicable) and ensure `chmod 600 /opt/vibelms/data/.secret-key` before starting the stack.

### Verifying Backups (`scripts/verify-backup-restore.sh`)
Run `scripts/verify-backup-restore.sh` against the latest local snapshot, a specific file path, or `--from-remote` to verify decryption, decompression, `PRAGMA integrity_check;`, and schema presence (`User` table) in an isolated temporary directory:
```bash
/opt/vibelms/scripts/verify-backup-restore.sh
/opt/vibelms/scripts/verify-backup-restore.sh /opt/vibelms/backups/vibelms-20270101-030000.db.gz
BACKUP_OFFHOST_ENABLED=true RCLONE_REMOTE="r2-crypt:vibelms-backups" /opt/vibelms/scripts/verify-backup-restore.sh --from-remote
```

## 5. GitHub Actions CI/CD Auto-Deploy
- Push to a **private GitHub repo** (`main` branch).
- On the VPS, authenticate Docker once against GHCR using a classic PAT with `read:packages`:
  `echo "<TOKEN>" | docker login ghcr.io -u <github-user> --password-stdin`
- In GitHub repo **Settings → Secrets and variables → Actions**, add:
  - Secrets: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`
  - Variable: `ENABLE_VPS_DEPLOY` = `true`

## 6. Instant Rollback
```bash
# Pin to any previous Git SHA or SemVer tag in .env
VIBELMS_IMAGE=ghcr.io/<your-org>/<your-repo>:v0.1.0 docker compose up -d app
```
