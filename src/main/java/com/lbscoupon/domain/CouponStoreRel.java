package com.lbscoupon.domain;

import lombok.Data;

/**
 * 券与门店的关联行。用一个轻量对象承载，而不是 Map，
 * 这样 MyBatis 能按 map-underscore-to-camel-case 把 coupon_id 映射成 couponId，
 * 不用在业务代码里猜 Map 的 key 到底是大写还是小写。
 */
@Data
public class CouponStoreRel {

    private Long couponId;

    private Long storeId;
}
