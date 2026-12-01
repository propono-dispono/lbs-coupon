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

# Mac/Linux 启动脚本：包里的 runtime 是 Windows 版 JRE，Mac 用不了，
# 所以这个脚本走系统 java，并在版本不够时给出人话提示
cp start.sh "$STAGE/start.sh"
chmod +x "$STAGE/start.sh"

# 给面试官看的三步说明（GBK 编码，Windows 记事本直接双击能读）
cp 0-先看我.txt "$STAGE/0-先看我.txt"

cp README.md "$STAGE/README.md" 2>/dev/null || true
mkdir -p "$STAGE/docs"
cp docs/*.md "$STAGE/docs/" 2>/dev/null || true

# ---------------------------------------------------------------
# 版本标记：让「我下的是新包还是旧包」这件事一眼可辨。
# 之前因为无法分辨，出现过「改了代码、传了包、结果还在测旧包」的反复。
# 用 GBK 写，Windows 记事本双击可直接读。
# ---------------------------------------------------------------
GIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
BUILD_TIME="$(date '+%Y-%m-%d %H:%M:%S')"
{
  echo "构建时间：$BUILD_TIME"
  echo "Git 提交：$GIT_SHA"
  echo "Git 分支：$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)"
  echo ""
  echo "如何确认自己用的是最新包："
  echo "  1. 看根目录有没有「运行说明.txt」和「start.sh」"
  echo "  2. 用记事本打开 start.bat，第二行附近应出现 chcp 936"
  echo "  3. 启动后控制台中文应正常显示，且不再刷 favicon 的报错堆栈"
} | iconv -f UTF-8 -t GBK > "$STAGE/版本信息.txt" 2>/dev/null || true

echo "==> 5/5 压缩"
# 【为什么不用 tar -a】Windows 上的 bsdtar 对「按扩展名自动选格式」支持不稳定，
# 实测会产出「内容是 tar、扩展名却是 .zip」的假包：tar 自己解得开，
# 但 Windows 资源管理器双击打不开，用户会以为文件损坏。
# Python 的 zipfile 确定性写 ZIP，并会自动给中文文件名打 UTF-8 标记位。
rm -rf "$STAGE/data"   # 演示数据不打进包，首次启动由程序自动生成

ZIP_OUT="$DIST/lbs-coupon-win-x64.zip"
PYBIN="$(command -v python || command -v python3 || true)"

if [ -n "$PYBIN" ]; then
  "$PYBIN" - "$STAGE" "$ZIP_OUT" <<'PYEOF'
import sys, os, zipfile
stage, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    for root, dirs, files in os.walk(stage):
        dirs[:] = [d for d in dirs if d != 'data']
        for f in files:
            full = os.path.join(root, f)
            z.write(full, os.path.relpath(full, stage).replace(os.sep, '/'))
print('zip 已生成')
PYEOF
elif command -v zip >/dev/null 2>&1; then
  (cd "$STAGE" && zip -qr "$ZIP_OUT" .)
else
  echo "既没有 python 也没有 zip，无法打包"; exit 1
fi

# 打完立即自检：文件头必须是 PK，否则说明打成了别的格式
"$PYBIN" -c "
import zipfile, sys, os
p = sys.argv[1]
head = open(p, 'rb').read(4)
if head != b'PK\x03\x04':
    print('打包失败：文件头不是 ZIP，实际是', head.hex()); sys.exit(1)
z = zipfile.ZipFile(p)
bad = z.testzip()
if bad is not None:
    print('打包失败：CRC 不通过 ->', bad); sys.exit(1)
print('自检通过：ZIP 格式正常，%d 个文件，%.1f MB' % (len(z.namelist()), os.path.getsize(p)/1024/1024))
" "$ZIP_OUT"

cd "$ROOT"
echo
echo "构建完成："
echo "  目录  $STAGE"
echo "  压缩包 $DIST/lbs-coupon-win-x64.zip"
du -sh "$DIST/lbs-coupon-win-x64.zip" 2>/dev/null || true
du -sh "$STAGE/runtime" 2>/dev/null || true
