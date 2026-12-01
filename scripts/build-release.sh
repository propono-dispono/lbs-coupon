#!/usr/bin/env bash
# ============================================================================
# 构建「绿色包」：jar + 精简 JRE + 启动脚本，打包成一个 zip。
#
# 用法：bash scripts/build-release.sh
# 产物：dist/lbs-coupon-win-x64.zip
#
# 【为什么要 jlink】完整 JDK 有 300 多 MB，能跑这个项目的只有十几个模块。
# jlink 把用不到的编译器、调试器、国际化资源裁掉，最终约 45MB，
# 让面试官下载快、解压快，也让「绿色免安装」这件事成立。
# ============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

JAVA_HOME="${JAVA_HOME:-E:/JDK21}"
MVN="${MVN:-$HOME/.m2/wrapper/dists/apache-maven-3.9.9/8e74001100ff70d6af083c5511fcc5ec49282d7017cde82c3698eee8fdf86698/bin/mvn}"

DIST="$ROOT/dist"
STAGE="$DIST/stage"

echo "==> 1/5 清理旧产物"
rm -rf "$DIST"
mkdir -p "$STAGE"

echo "==> 2/5 打包 jar"
"$MVN" -q -DskipTests clean package

echo "==> 3/5 jlink 裁剪 JRE"
# 模块说明：
#   java.base        语言核心
#   java.sql         JDBC / H2
#   java.naming      JNDI，Spring 上下文需要
#   java.desktop     Desktop.browse() 自动打开浏览器
#   java.management  Spring Boot Actuator 与 Tomcat 的 MBean
#   java.security.jgss  Spring Security 依赖链
#   java.instrument  字节码增强（MyBatis / CGLIB）
#   java.xml         MyBatis 解析 XML
#   jdk.unsupported  Spring 大量使用 sun.misc.Unsafe，漏了这个启动直接崩
#   jdk.crypto.ec    TLS 椭圆曲线，连外部 HTTPS 时需要
#   java.net.http    HttpClient
#   jdk.charsets     处理非 UTF-8 的遗留编码
"$JAVA_HOME/bin/jlink" \
  --add-modules java.base,java.sql,java.naming,java.desktop,java.management,java.security.jgss,java.instrument,java.xml,jdk.unsupported,jdk.crypto.ec,java.net.http,jdk.charsets \
  --strip-debug --no-header-files --no-man-pages --compress=2 \
  --output "$STAGE/runtime"

echo "==> 4/5 组装目录"
cp target/app.jar "$STAGE/app.jar"
cp start.bat "$STAGE/start.bat"
cp README.md "$STAGE/README.md" 2>/dev/null || true
mkdir -p "$STAGE/docs"
cp docs/*.md "$STAGE/docs/" 2>/dev/null || true

echo "==> 5/5 压缩"
cd "$STAGE"
if command -v zip >/dev/null 2>&1; then
  zip -qr "$DIST/lbs-coupon-win-x64.zip" .
else
  # Git Bash 里通常没有 zip，用 PowerShell 的 Compress-Archive 兜底
  powershell -NoProfile -Command \
    "Compress-Archive -Path '$STAGE/*' -DestinationPath '$DIST/lbs-coupon-win-x64.zip' -Force"
fi

cd "$ROOT"
echo
echo "构建完成："
echo "  目录  $STAGE"
echo "  压缩包 $DIST/lbs-coupon-win-x64.zip"
du -sh "$DIST/lbs-coupon-win-x64.zip" 2>/dev/null || true
du -sh "$STAGE/runtime" 2>/dev/null || true
