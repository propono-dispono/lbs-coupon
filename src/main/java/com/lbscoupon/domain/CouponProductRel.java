package com.lbscoupon.domain;

import lombok.Data;

/**
 * 券与商品的关联行。与 {@link CouponStoreRel} 对称，
 * 用轻量对象而不是 Map，是为了让 MyBatis 按下划线转驼峰自动映射 product_id -> productId。
 */
@Data
public class CouponProductRel {

    private Long couponId;

    private Long productId;
}
