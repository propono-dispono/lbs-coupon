package com.lbscoupon.domain.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import com.lbscoupon.domain.enums.CouponScope;
import com.lbscoupon.domain.enums.CouponType;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 优惠券。
 *
 * <p>注意金额字段统统以「分」为单位：{@code faceValueCents = 1000} 表示 10 元。
 * 用整数存钱是支付系统的通行做法，避免浮点误差导致对账差几分钱。</p>
 */
@Data
@TableName("coupon")
public class Coupon {

    @TableId(type = IdType.AUTO)
    private Long id;

    /** 券面标题，如「满 30 减 8」 */
    private String title;

    private CouponType type;

    /** CASH / THRESHOLD 的减免金额（分）；DISCOUNT 类型为 null */
    private Integer faceValueCents;

    /** DISCOUNT 类型的折扣基点：8500 表示 8.5 折；其他类型为 null */
    private Integer discountBp;

    /** 使用门槛（分），0 表示无门槛 */
    private Integer thresholdCents;

    private LocalDateTime startAt;

    private LocalDateTime endAt;

    /** 总库存 */
    private Integer totalStock;

    /** 已领取数量。冗余在这里是为了让扣库存能用一条 SQL 原子完成 */
    private Integer claimedCount;

    /** 每人限领张数 */
    private Integer perUserLimit;

    private CouponScope scope;

    /** 1 上架 / 0 下架 */
    private Integer status;

    private String description;

    private LocalDateTime createdAt;

    private LocalDateTime updatedAt;

    /** 剩余库存，供接口直接返回 */
    public int remainingStock() {
        return Math.max(0, totalStock - claimedCount);
    }

    /** 是否还有库存 */
    public boolean hasStock() {
        return claimedCount < totalStock;
    }
}
