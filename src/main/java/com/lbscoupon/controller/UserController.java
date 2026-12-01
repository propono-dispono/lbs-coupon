package com.lbscoupon.controller;

import com.lbscoupon.common.Result;
import com.lbscoupon.dto.response.MyCouponVO;
import com.lbscoupon.dto.response.UserVO;
import com.lbscoupon.service.CouponService;
import com.lbscoupon.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 消费者端：用户信息与我的券。
 */
@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
public class UserController {

    private final UserService userService;
    private final CouponService couponService;

    /**
     * 用户信息。
     *
     * <p>示例：{@code GET /api/users/1/profile}</p>
     * <p>返回：昵称、脱敏手机号、已领张数、未使用张数、会员等级</p>
     */
    @GetMapping("/{id}/profile")
    public Result<UserVO> profile(@PathVariable Long id) {
        return Result.ok(userService.profile(id));
    }

    /** 我的券列表（按领取时间倒序） */
    @GetMapping("/{id}/coupons")
    public Result<List<MyCouponVO>> myCoupons(@PathVariable Long id) {
        return Result.ok(couponService.findMyCoupons(id));
    }
}
