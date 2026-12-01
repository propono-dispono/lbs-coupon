#!/usr/bin/env bash
# ============================================================================
# 把本地产出的绿色包部署到服务器。
#
# 用法：bash deploy/deploy.sh root@your-server-ip
#
# 前提：本地已经执行过 scripts/build-release.sh，dist/stage 目录存在
# ============================================================================
set -euo pipefail

SERVER="${1:?用法: bash deploy/deploy.sh user@host}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAGE="$ROOT/dist/stage"
REMOTE_DIR="/opt/lbs-coupon"

[ -d "$STAGE" ] || { echo "找不到 $STAGE，请先执行 scripts/build-release.sh"; exit 1; }

echo "==> 1/5 上传文件到 $SERVER:$REMOTE_DIR"
ssh "$SERVER" "mkdir -p $REMOTE_DIR /var/log/lbs-coupon"
rsync -avz --delete \
  --exclude 'data/' \
  "$STAGE/" "$SERVER:$REMOTE_DIR/"

echo "==> 2/5 安装 systemd 单元"
scp "$ROOT/deploy/lbs-coupon.service" "$SERVER:/etc/systemd/system/"

echo "==> 3/5 启动服务"
# 【注意】首次部署前请把 service 文件里的 admin-token 换成强随机串
ssh "$SERVER" "systemctl daemon-reload && systemctl enable lbs-coupon && systemctl restart lbs-coupon"

echo "==> 4/5 等待就绪"
sleep 6
ssh "$SERVER" "curl -s -o /dev/null -w 'health: %{http_code}\n' http://127.0.0.1:8080/api/health"

echo "==> 5/5 完成"
echo "接下来在 1Panel / Nginx 里把 demo.你的域名 反代到 127.0.0.1:8080，并申请 SSL 证书。"
echo "参考 deploy/nginx.conf"
