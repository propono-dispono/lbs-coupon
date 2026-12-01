#!/usr/bin/env bash
# ============================================================
#  星际咖啡 · 附近领券系统  Mac / Linux 启动脚本
#
#  注意：包里的 runtime/ 是 Windows 版 JRE，Mac/Linux 用不了，
#  所以这个脚本优先使用系统安装的 Java。
# ============================================================

cd "$(dirname "$0")" || exit 1

# 按优先级找 Java：JAVA_HOME -> PATH
if [ -n "$JAVA_HOME" ] && [ -x "$JAVA_HOME/bin/java" ]; then
    JAVA="$JAVA_HOME/bin/java"
elif command -v java >/dev/null 2>&1; then
    JAVA="java"
else
    echo "============================================================"
    echo " 未找到 Java"
    echo ""
    echo " 请先安装 JDK 21（免费）："
    echo "   https://adoptium.net/temurin/releases/?version=21"
    echo ""
    echo " 装好后重新运行本脚本即可。"
    echo "============================================================"
    exit 1
fi

# 校验版本：低于 21 直接提示，避免出现看不懂的 UnsupportedClassVersionError
VER=$("$JAVA" -version 2>&1 | head -1 | sed -E 's/.*"([0-9]+).*/\1/')
if [ "$VER" -lt 21 ] 2>/dev/null; then
    echo "当前 Java 版本是 $VER，本项目需要 21。"
    echo "请安装 JDK 21：https://adoptium.net/temurin/releases/?version=21"
    exit 1
fi

echo "============================================================"
echo "  星际咖啡 · 附近领券系统"
echo "============================================================"
echo ""
echo " 正在启动，首次启动约需 3 到 5 秒"
echo " 启动后请在浏览器打开：http://127.0.0.1:8080"
echo ""
echo " 【停止服务】按 Ctrl+C"
echo "============================================================"
echo ""

exec "$JAVA" -jar app.jar
