@echo off
chcp 65001 >nul
setlocal

cd /d "%~dp0"

echo.
echo  ==========================================================
echo    星际咖啡 · 附近领券系统
echo  ==========================================================
echo.

set "APP_JAR=app.jar"
if not exist "%APP_JAR%" (
    echo  [错误] 当前目录下找不到 app.jar
    echo         请确认压缩包是否已完整解压，不要直接在压缩包内双击运行。
    echo.
    pause
    exit /b 1
)

rem 优先用随包附带的精简 JRE，这样面试官机器上不需要装 JDK
set "JAVA=%~dp0runtime\bin\java.exe"
if not exist "%JAVA%" (
    echo  [提示] 未找到内置 JRE，尝试使用系统已安装的 Java
    set "JAVA=java"
    where java >nul 2>nul
    if errorlevel 1 (
        echo  [错误] 系统里也没有可用的 Java。
        echo         请把 runtime 文件夹放回本目录，或安装 JDK 21。
        echo.
        pause
        exit /b 1
    )
)

echo  正在启动服务，首次启动约需 3 到 5 秒...
echo  启动后浏览器会自动打开，若没有请手动访问 http://127.0.0.1:8080
echo.
echo  【关闭服务】直接关掉这个黑窗口，或按 Ctrl+C
echo  ==========================================================
echo.

"%JAVA%" -jar "%APP_JAR%"

rem 服务异常退出时，pause 让错误信息留在屏幕上，避免窗口一闪而过
echo.
echo  服务已停止。如果上面有报错，请把报错内容截图反馈。
pause
