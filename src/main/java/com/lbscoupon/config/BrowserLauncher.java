package com.lbscoupon.config;

import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.awt.Desktop;
import java.net.URI;

/**
 * 启动完成后自动打开浏览器。
 *
 * <p>【为什么不用 bat 里 timeout 8 秒再 start】定时是猜的：机器慢的时候 8 秒还没起完，
 * 浏览器打开是白屏，面试官会以为程序坏了。监听 ApplicationReadyEvent 是「真的就绪了才开」，
 * 多慢的机器都不会白屏。</p>
 *
 * <p>【为什么整段包在 try-catch 里】服务器上没有图形界面（headless），
 * 调用 Desktop 会抛 HeadlessException。这个功能失败绝不能影响服务本身启动。</p>
 */
@Component
@RequiredArgsConstructor
public class BrowserLauncher {

    private static final Logger log = LoggerFactory.getLogger(BrowserLauncher.class);

    private final AppProperties appProperties;
    private final Environment environment;

    @EventListener(ApplicationReadyEvent.class)
    public void openBrowserOnReady() {
        if (!appProperties.isOpenBrowser()) {
            return;
        }
        String port = environment.getProperty("server.port", "8080");
        String url = "http://127.0.0.1:" + port;

        log.info("========================================================");
        log.info("  演示地址  {}", url);
        log.info("  管理端    {}/admin.html", url);
        log.info("  管理令牌  {}", appProperties.getAdminToken());
        log.info("========================================================");

        try {
            if (!Desktop.isDesktopSupported()) {
                log.debug("当前环境不支持 Desktop，跳过自动打开浏览器");
                return;
            }
            Desktop.getDesktop().browse(new URI(url));
        } catch (Exception ex) {
            // 打不开浏览器不是错误，用户手动输地址即可
            log.debug("自动打开浏览器失败：{}", ex.getMessage());
        }
    }
}
