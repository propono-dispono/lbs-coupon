package com.lbscoupon.config;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Web 层配置：拦截器注册与跨域。
 */
@Configuration
@RequiredArgsConstructor
public class WebConfig implements WebMvcConfigurer {

    private final AdminAuthInterceptor adminAuthInterceptor;

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(adminAuthInterceptor)
                // 只拦管理端。消费者端接口是公开的，加鉴权反而让演示多一步
                .addPathPatterns("/api/admin/**")
                // 登录与探活本身不能要求令牌，否则永远登不进去
                .excludePathPatterns("/api/admin/ping", "/api/admin/login");
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        // 前端和接口同端口部署（都是 Spring Boot 的静态资源），生产上其实不需要跨域。
        // 这里放开仅为了本地调试时能用别的端口打开页面。
        registry.addMapping("/api/**")
                .allowedOriginPatterns("http://localhost:*", "http://127.0.0.1:*")
                .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
                .allowedHeaders("*")
                .allowCredentials(true)
                .maxAge(3600);
    }
}
