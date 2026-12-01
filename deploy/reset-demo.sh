#!/usr/bin/env bash
# ============================================================================
# 重置演示数据。
#
# 【为什么需要】在线演示上线后，面试官可能随手删券、改库存，第二天打开就是残缺状态。
# 演示数据全部由 data.sql 生成，重建只要一秒，所以直接删库重启最省事。
#
# 用法：bash deploy/reset-demo.sh          （在服务器上执行）
# 挂到定时任务：0 4 * * * bash /opt/lbs-coupon/reset-demo.sh
# ============================================================================
set -euo pipefail

APP_DIR="/opt/lbs-coupon"
SERVICE="lbs-coupon"

echo "==> 停止服务"
systemctl stop "$SERVICE" || true

echo "==> 删除数据文件（下次启动会自动重建并灌入演示数据）"
rm -f "$APP_DIR"/data/lbs.mv.db "$APP_DIR"/data/lbs.trace.db

echo "==> 启动服务"
systemctl start "$SERVICE"

sleep 6
if curl -sf "http://127.0.0.1:8080/api/health" > /dev/null; then
  echo "==> 重置完成"
else
  echo "==> 重置后健康检查失败，请查看 journalctl -u $SERVICE -n 50"
  exit 1
fi
