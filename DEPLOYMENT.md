# VibeLMS VPS Deployment Runbook (Ubuntu 22.04 · 2 vCPU · 4 GB RAM · 50 GB SSD)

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

# Firewall: only SSH, HTTP, HTTPS
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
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

# Start Caddy + VibeLMS (with baked-in Kokoro-82M TTS) + Gotenberg document preview sidecar
# Runs `prisma migrate deploy` automatically on startup
docker compose up -d
```

## 3. Initial Production Security Checklist
1. Open `https://<your-domain>/setup` to create your initial Administrator account (locked automatically once the first user exists).
2. Set `APP_URL` and `DOMAIN` in `.env` so OAuth callbacks and verification/reset emails always resolve to your canonical HTTPS origin.
3. Optional: set a dedicated 32+ character `DRIVE_ENCRYPTION_KEY` in `.env` (otherwise a random key is auto-generated at `./data/.secret-key` with `0600` permissions — include it in your off-host backup if you connect Google Drive).
4. Configure SMTP in `.env` and email verification mode (`off` / `soft` / `strict`) + self-registration policy in `/admin` → **LMS Controls**.
5. Confirm `https://<your-domain>/api/health` returns `{"ok":true,"db":"ok",...}` and verify `docker compose ps` shows `vibelms-app`, `vibelms-gotenberg`, and `vibelms-caddy` healthy.

## 4. Nightly Backups (cron)
```bash
crontab -e
# Run every night at 03:00 UTC (keeps 14 days locally)
0 3 * * * /opt/vibelms/scripts/backup-db.sh >> /var/log/vibelms-backup.log 2>&1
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
