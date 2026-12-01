package com.lbscoupon.controller;

import com.lbscoupon.common.Result;
import com.lbscoupon.dto.request.NicknameLoginRequest;
import com.lbscoupon.dto.response.LoginVO;
import com.lbscoupon.dto.response.MyCouponVO;
import com.lbscoupon.dto.response.UserVO;
import com.lbscoupon.service.CouponService;
import com.lbscoupon.service.UserService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 消费者端：登录、用户信息、我的券。
 */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class UserController {

    private final UserService userService;
    private final CouponService couponService;

    /**
     * 昵称登录（不存在则自动注册）。
     *
     * <p>示例：{@code POST /api/auth/login {"nickname":"沈行知"}}</p>
     * <p>返回：userId、nickname、token、profile</p>
     */
    @PostMapping("/auth/login")
    public Result<LoginVO> login(@Valid @RequestBody NicknameLoginRequest request) {
        return Result.ok(userService.loginOrRegister(request.getNickname()));
    }

    /** 用户信息：昵称、脱敏手机号、持券数、会员等级 */
    @GetMapping("/users/{id}/profile")
    public Result<UserVO> profile(@PathVariable Long id) {
        return Result.ok(userService.profile(id));
    }

    /** 我的券列表（按领取时间倒序） */
    @GetMapping("/users/{id}/coupons")
    public Result<List<MyCouponVO>> myCoupons(@PathVariable Long id) {
        return Result.ok(couponService.findMyCoupons(id));
    }
}
