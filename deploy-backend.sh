#!/usr/bin/env bash
# ==============================================================================
# deploy-backend.sh (Salary Calculator Project)
# ------------------------------------------------------------------------------
# Syncs local core/ + backend/ code to Google Cloud VM and restarts salary.service.
#
# Usage:
#   ./deploy-backend.sh             # Syncs code and restarts service
#   ./deploy-backend.sh --deps      # Syncs code, updates pip requirements, and restarts
# ==============================================================================

set -e

GREEN='\033[0;32m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

echo -e "${CYAN}[*] Starting Salary Calculator backend deployment to GCP...${NC}"

if ! ssh -q -o BatchMode=yes -o ConnectTimeout=5 gcp exit; then
  echo -e "${RED}[!] Error: Could not connect to 'gcp'. Make sure your VM is running.${NC}"
  exit 1
fi

echo -e "${CYAN}[1/3] Syncing core/ and backend/ code to GCP VM...${NC}"
ssh gcp "mkdir -p ~/salary-calculator/core ~/salary-calculator/backend"
rsync -avz \
  --exclude="__pycache__" \
  --exclude="*.pyc" \
  --exclude=".pytest_cache" \
  --exclude=".DS_Store" \
  core/ gcp:~/salary-calculator/core/

rsync -avz \
  --exclude="venv" \
  --exclude="__pycache__" \
  --exclude="*.pyc" \
  --exclude=".pytest_cache" \
  --exclude=".DS_Store" \
  backend/ gcp:~/salary-calculator/backend/

if [[ "$1" == "--deps" || "$1" == "-d" ]]; then
  echo -e "${YELLOW}[2/3] Installing/updating Python dependencies...${NC}"
  ssh gcp "~/salary-calculator/backend/venv/bin/pip install -r ~/salary-calculator/backend/requirements.txt"
else
  echo -e "${CYAN}[2/3] Skipping pip install (use --deps to update requirements)${NC}"
fi

echo -e "${CYAN}[3/3] Restarting FastAPI salary service...${NC}"
ssh gcp "sudo systemctl restart salary.service"

sleep 1
echo -e "${GREEN}[✔] Deployment successful! salary.service restarted on GCP.${NC}"
