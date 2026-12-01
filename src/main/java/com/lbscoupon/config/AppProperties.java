package com.lbscoupon.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * 应用配置，对应 application.yml 里 app.* 这一段。
 *
 * <p>【为什么用 @ConfigurationProperties 而不是到处 @Value】集中在一处定义、一处校验，
 * 而且 IDE 能补全。散落的 @Value 一旦拼错 key，启动不报错、运行时才拿到 null。</p>
 */
@Data
@Component
@ConfigurationProperties(prefix = "app")
public class AppProperties {

    /** 管理端令牌，请求头 X-Admin-Token 必须与之相等 */
    private String adminToken = "dev-admin-token-change-me";

    /** 管理端登录账号 */
    private String adminUsername = "admin";

    /** 管理端登录密码。演示环境写在配置里，生产应改为环境变量注入 */
    private String adminPassword = "123456";

    /** 默认检索半径（公里） */
    private int defaultRadiusKm = 5;

    /** 允许的最大检索半径，防止前端传 99999 把整库拉出来 */
    private int maxRadiusKm = 20;

    /** 启动完成后是否自动打开浏览器，服务器部署时必须关掉 */
    private boolean openBrowser = true;
}
