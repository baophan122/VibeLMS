# VibeLMS VPS Deployment Runbook (Ubuntu 22.04 · 3 vCPU · 4 GB RAM · 50 GB SSD)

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
# Edit .env: set DOMAIN, APP_URL, VIBELMS_IMAGE=ghcr.io/<your-org>/<your-repo>:main
nano .env

# Download PiperTTS UK & US voice models (~130 MB) into ./data/piper
bash scripts/setup-piper.sh

# Start Caddy + VibeLMS (runs prisma migrate deploy automatically)
docker compose up -d
```

## 3. Initial Production Security Checklist
1. Log into the seeded admin account (or run `docker compose exec app npx tsx prisma/seed.ts` if bootstrapping a fresh DB).
2. **Immediately rotate all passwords** (especially `admin@vibelms.local`) and disable/delete unused demo accounts via `/admin` → **Users**.
3. Set `Allow student self-registration` in `/admin` → **LMS Controls** if you want invite-only cohorts.
4. Confirm `https://<your-domain>/api/health` returns `{"ok":true,"db":"ok",...}`.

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
