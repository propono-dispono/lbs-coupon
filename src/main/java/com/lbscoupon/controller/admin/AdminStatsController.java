package com.lbscoupon.controller.admin;

import com.lbscoupon.common.Result;
import com.lbscoupon.service.AdminCatalogService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * 管理端总览。
 */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminStatsController {

    private final AdminCatalogService adminCatalogService;

    /**
     * 后台首页的统计卡片。
     *
     * <p>示例：{@code GET /api/admin/stats}（需带 X-Admin-Token）</p>
     * <p>返回：券总数、上架数、门店数、商品数、累计领取、库存告警数</p>
     */
    @GetMapping("/stats")
    public Result<Map<String, Object>> stats() {
        return Result.ok(adminCatalogService.stats());
    }
}
