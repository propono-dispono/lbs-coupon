package com.lbscoupon.controller;

import com.lbscoupon.common.BusinessException;
import com.lbscoupon.common.ErrorCode;
import com.lbscoupon.common.Result;
import com.lbscoupon.dto.response.CouponDetailVO;
import com.lbscoupon.dto.response.MyCouponVO;
import com.lbscoupon.dto.response.NearbyCouponResult;
import com.lbscoupon.service.CouponService;
import com.lbscoupon.service.StoreService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 消费者端：附近券查询、券详情、我的券。
 */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class CouponController {

    private final CouponService couponService;
    private final StoreService storeService;

    /**
     * 附近可领取的券。
     *
     * <p>示例请求：{@code GET /api/coupons/nearby?lat=23.1245&lng=113.3615&userId=1}</p>
     * <p>示例响应（棠下为中心，5 公里）：total=4，items 按最近门店距离升序，
     * 第一张是「新人立减 10 元」（棠下总店 70 米）。</p>
     */
    @GetMapping("/coupons/nearby")
    public Result<NearbyCouponResult> nearby(@RequestParam double lat,
                                             @RequestParam double lng,
                                             @RequestParam(required = false) Double radiusKm,
                                             @RequestParam(required = false) Long userId) {
        validateCoordinate(lat, lng);
        double radius = storeService.normalizeRadius(radiusKm);
        var items = couponService.findNearbyCoupons(lat, lng, radius, userId);
        return Result.ok(new NearbyCouponResult(lat, lng, radius, items.size(), items));
    }

    /**
     * 券详情。
     *
     * <p>带 lat/lng 时，可用门店会按距离排序并显示「距你多远」；不带就只列门店，不算距离。</p>
     */
    @GetMapping("/coupons/{id}")
    public Result<CouponDetailVO> detail(@PathVariable Long id,
                                         @RequestParam(required = false) Double lat,
                                         @RequestParam(required = false) Double lng,
                                         @RequestParam(required = false) Long userId) {
        if (lat != null && lng != null) {
            validateCoordinate(lat, lng);
        }
        return Result.ok(couponService.getDetail(id, lat, lng, userId));
    }

    /** 我的券 */
    @GetMapping("/users/{userId}/coupons")
    public Result<List<MyCouponVO>> myCoupons(@PathVariable Long userId) {
        return Result.ok(couponService.findMyCoupons(userId));
    }

    /**
     * 附近门店（不限于有券的门店），用于地图打点和「附近门店」列表。
     */
    @GetMapping("/stores/nearby")
    public Result<List<com.lbscoupon.dto.response.StoreDistanceVO>> nearbyStores(
            @RequestParam double lat,
            @RequestParam double lng,
            @RequestParam(required = false) Double radiusKm) {
        validateCoordinate(lat, lng);
        return Result.ok(storeService.findNearby(lat, lng, radiusKm));
    }

    /**
     * 按关键词搜索门店，供地址搜索框的下拉建议使用。
     *
     * <p>示例：{@code GET /api/stores/search?keyword=大学城}</p>
     */
    @GetMapping("/stores/search")
    public Result<List<com.lbscoupon.dto.response.StoreDistanceVO>> searchStores(
            @RequestParam String keyword) {
        return Result.ok(storeService.search(keyword));
    }

    /**
     * 经纬度边界校验。
     *
     * <p>【为什么要在 Controller 层挡一次】不挡的话 lat=999 会被当成合法值传进包围盒计算，
     * 算出一个荒谬的区间，最后返回空列表——用户看到的是「附近没有券」，而不是「你参数传错了」，
     * 排查时会被误导。</p>
     */
    private void validateCoordinate(double lat, double lng) {
        if (lat < -90 || lat > 90) {
            throw new BusinessException(ErrorCode.INVALID_ARGUMENT, "纬度必须在 -90 到 90 之间");
        }
        if (lng < -180 || lng > 180) {
            throw new BusinessException(ErrorCode.INVALID_ARGUMENT, "经度必须在 -180 到 180 之间");
        }
    }
}
