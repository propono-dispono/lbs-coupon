@echo off
setlocal
cd /d "%~dp0"
rem 强制控制台代码页为 GBK，与下面 JVM 的 file.encoding=GBK 对齐
chcp 936 >nul 2>&1

echo.
echo  ==========================================================
echo    星际咖啡 · 附近领券系统
echo  ==========================================================
echo.

set "APP_JAR=app.jar"
if not exist "%APP_JAR%" goto :nojar

rem 优先用随包附带的精简 JRE，这样目标机器上不需要装 JDK
set "JAVA=%~dp0runtime\bin\java.exe"
if not exist "%JAVA%" goto :systemjava

echo  正在启动服务，首次启动约需 3 到 5 秒
echo  启动后浏览器会自动打开
echo  如果没有自动打开，请手动在浏览器里输入 127.0.0.1:8080
echo.
echo  【关闭服务】直接关掉这个黑窗口，或者按 Ctrl+C
echo  ==========================================================
echo.

"%JAVA%" -Dfile.encoding=GBK -Dstdout.encoding=GBK -Dstderr.encoding=GBK -jar "%APP_JAR%"
goto :end

:systemjava
echo  [提示] 未找到内置 JRE，改用系统已安装的 Java
where java >nul 2>nul
if errorlevel 1 goto :nojava
java -Dfile.encoding=GBK -Dstdout.encoding=GBK -Dstderr.encoding=GBK -jar "%APP_JAR%"
goto :end

:nojava
echo  [错误] 系统里也没有可用的 Java
echo         请把 runtime 文件夹放回本目录，或者安装 JDK 21
goto :end

:nojar
echo  [错误] 当前目录下找不到 app.jar
echo.
if exist "pom.xml" goto :sourcepkg
echo      请确认压缩包是否已完整解压
echo      不要在压缩包的预览窗口里直接双击运行
goto :end

:sourcepkg
echo  你解压的是「源码包」，它不能双击运行
echo.
echo  源码包需要用 Maven 启动，在本目录打开命令行执行
echo.
echo      mvnw.cmd spring-boot:run
echo.
echo  前提是已安装 JDK 21
echo  若想双击就跑，请到仓库的 Release 页面下载这个文件
echo      lbs-coupon-win-x64.zip
goto :end

:end
echo.
pause
