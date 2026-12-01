package com.lbscoupon.domain.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.lbscoupon.domain.entity.CouponClaim;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

public interface CouponClaimMapper extends BaseMapper<CouponClaim> {

    /**
     * 统计某用户在某张券上已经领了几张。
     *
     * <p>【为什么要数而不是查「有没有」】因为 per_user_limit 可能是 2 张、3 张，
     * 不一定是 1。用 count 才能同时支持「一人一张」和「一人三张」两种规则。</p>
     */
    @Select("SELECT COUNT(*) FROM coupon_claim WHERE coupon_id = #{couponId} AND user_id = #{userId}")
    int countByCouponAndUser(@Param("couponId") Long couponId, @Param("userId") Long userId);
}
