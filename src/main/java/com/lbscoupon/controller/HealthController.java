package com.lbscoupon.controller;

import com.lbscoupon.common.Result;
import com.lbscoupon.service.AdminCatalogService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 健康检查与元信息。
 *
 * <p>【为什么要有 /api/health】部署到服务器后，Nginx 探活、宝塔的监控、
 * systemd 的 ReadinessCheck 都需要一个不依赖数据库的轻量端点。
 * 它顺便也让面试官能快速确认「服务确实起来了」。</p>
 */
@RestController
@RequiredArgsConstructor
public class HealthController {

    private final AdminCatalogService adminCatalogService;

    @GetMapping("/api/health")
    public Result<Map<String, Object>> health() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", "UP");
        body.put("time", LocalDateTime.now());
        body.put("couponCount", adminCatalogService.countCoupons());
        return Result.ok(body);
    }

    /** 管理端令牌自检：前端拿到令牌后先打这个接口验证，省得每次都要真的改一次数据才发现密码错 */
    @GetMapping("/api/admin/ping")
    public Result<Map<String, Object>> adminPing() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("ok", true);
        body.put("message", "管理令牌校验通过");
        return Result.ok(body);
    }
}
