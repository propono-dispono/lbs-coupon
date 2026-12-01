package com.lbscoupon.controller.admin;

import com.lbscoupon.common.Result;
import com.lbscoupon.dto.request.CouponSaveRequest;
import com.lbscoupon.dto.response.AdminCouponVO;
import com.lbscoupon.service.AdminCouponService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 管理端：优惠券维护。
 *
 * <p>【为什么路径都带 /admin】一眼能看出这是管理端接口，
 * 配合拦截器只需要拦 /api/admin/** 就能一次性保护全部写操作，不会漏。</p>
 *
 * <p>调用时请求头必须带 {@code X-Admin-Token: dev-admin-token-change-me}。</p>
 */
@RestController
@RequestMapping("/api/admin/coupons")
@RequiredArgsConstructor
public class AdminCouponController {

    private final AdminCouponService adminCouponService;

    @GetMapping
    public Result<List<AdminCouponVO>> list() {
        return Result.ok(adminCouponService.list());
    }

    @GetMapping("/{id}")
    public Result<AdminCouponVO> detail(@PathVariable Long id) {
        return Result.ok(adminCouponService.detail(id));
    }

    /** 新增券。请求体里同时带上 storeIds 与 productIds，一次事务落库 */
    @PostMapping
    public Result<Long> create(@Valid @RequestBody CouponSaveRequest request) {
        return Result.ok(adminCouponService.create(request));
    }

    /** 编辑券。门店/商品关联整体覆盖 */
    @PutMapping("/{id}")
    public Result<Void> update(@PathVariable Long id, @Valid @RequestBody CouponSaveRequest request) {
        adminCouponService.update(id, request);
        return Result.ok();
    }

    /** 上下架：status=1 上架，0 下架 */
    @PatchMapping("/{id}/status")
    public Result<Void> changeStatus(@PathVariable Long id, @RequestParam Integer status) {
        adminCouponService.changeStatus(id, status);
        return Result.ok();
    }

    @DeleteMapping("/{id}")
    public Result<Void> delete(@PathVariable Long id) {
        adminCouponService.delete(id);
        return Result.ok();
    }
}
