package com.lbscoupon.domain.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 领取记录。
 *
 * <p>【为什么券上已经有 claimed_count 了还要这张表】</p>
 * <ul>
 *   <li>claimed_count 是「计数器」，为了并发扣减能一条 SQL 完成；</li>
 *   <li>这张表是「流水」，为了回答「谁在什么时候领了什么、手里还有几张能用」。</li>
 * </ul>
 * <p>两者职责不同，缺一不可：只有计数器就没法做「我的券」，只有流水则每次扣库存都要 count 全表。</p>
 */
@Data
@TableName("coupon_claim")
public class CouponClaim {

    @TableId(type = IdType.AUTO)
    private Long id;

    private Long couponId;

    private Long userId;

    /** 领券时距离最近的那家可用门店，用于「我的券」里提示去哪家用 */
    private Long storeId;

    /** UNUSED 未使用 / USED 已使用 / EXPIRED 已过期 */
    private String status;

    private LocalDateTime claimedAt;
}
