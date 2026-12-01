package com.lbscoupon.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.lbscoupon.common.BusinessException;
import com.lbscoupon.common.ErrorCode;
import com.lbscoupon.domain.entity.AppUser;
import com.lbscoupon.domain.entity.CouponClaim;
import com.lbscoupon.domain.mapper.AppUserMapper;
import com.lbscoupon.domain.mapper.CouponClaimMapper;
import com.lbscoupon.dto.response.UserVO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * 用户信息。
 *
 * <p>【为什么要有这一层】之前前端直接写死 {@code userId=1}，界面也看不到"我是谁"。
 * 但业务上「每人限领」必须绑定一个确定的用户，所以至少要能把用户信息展示出来，
 * 让「领券记录归属于谁」这件事在界面上成立。</p>
 *
 * <p>真实系统这里是登录态解析出来的，本作业为了零配置演示，用路径参数传 userId，
 * 但服务端仍然要校验用户存在，不能任由前端编一个 id 就往库里写。</p>
 */
@Service
@RequiredArgsConstructor
public class UserService {

    private final AppUserMapper appUserMapper;
    private final CouponClaimMapper couponClaimMapper;

    public UserVO profile(Long userId) {
        AppUser user = appUserMapper.selectById(userId);
        if (user == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "用户不存在");
        }

        int claimed = couponClaimMapper.selectCount(new LambdaQueryWrapper<CouponClaim>()
                .eq(CouponClaim::getUserId, userId)).intValue();

        int unused = couponClaimMapper.selectCount(new LambdaQueryWrapper<CouponClaim>()
                .eq(CouponClaim::getUserId, userId)
                .eq(CouponClaim::getStatus, "UNUSED")).intValue();

        UserVO vo = new UserVO();
        vo.setId(user.getId());
        vo.setNickname(user.getNickname());
        vo.setPhoneMasked(mask(user.getPhone()));
        vo.setClaimedCount(claimed);
        vo.setUnusedCount(unused);
        // 演示用的等级规则：领得越多等级越高
        int level = claimed >= 5 ? 3 : (claimed >= 2 ? 2 : 1);
        vo.setLevel(level);
        vo.setLevelName(level == 3 ? "金卡会员" : (level == 2 ? "银卡会员" : "普通会员"));
        return vo;
    }

    /** 手机号脱敏：138-0000-0001 -> 138****0001。手机号属于隐私，接口不该原样返回 */
    private String mask(String phone) {
        if (phone == null || phone.length() < 7) {
            return phone;
        }
        String digits = phone.replaceAll("[^0-9]", "");
        if (digits.length() < 7) {
            return phone;
        }
        return digits.substring(0, 3) + "****" + digits.substring(digits.length() - 4);
    }
}
