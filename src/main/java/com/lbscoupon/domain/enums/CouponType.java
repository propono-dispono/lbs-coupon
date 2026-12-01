package com.lbscoupon.domain.enums;

/**
 * 券类型。
 *
 * <p>【为什么不用 0/1/2 存】数据库里存 CASH / DISCOUNT / THRESHOLD，
 * 看 SQL 结果时一眼就知道是什么券，不用回头翻代码对常量表。</p>
 */
public enum CouponType {

    /** 代金券：直接抵扣固定金额，如「立减 10 元」 */
    CASH,

    /** 折扣券：按比例打折，如「5 折」对应 discount_bp = 5000 */
    DISCOUNT,

    /** 满减券：达到门槛后抵扣固定金额，如「满 30 减 8」 */
    THRESHOLD
}
