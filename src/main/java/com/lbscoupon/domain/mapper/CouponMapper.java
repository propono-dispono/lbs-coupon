package com.lbscoupon.domain.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.lbscoupon.domain.entity.Coupon;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Update;

public interface CouponMapper extends BaseMapper<Coupon> {

    /**
     * 扣减库存（乐观锁 + 条件更新）。
     *
     * <p>【这是整个领券流程最关键的一行 SQL】</p>
     * <p>写法 {@code SET claimed_count = claimed_count + 1 WHERE claimed_count < total_stock}
     * 把「判断还有没有库存」和「扣减」压在同一条语句里交给数据库执行。</p>
     * <p>【为什么不能先查再改】先 SELECT 出库存 50、再 UPDATE 成 51，两个并发请求会同时读到 50，
     * 于是都判断「有货」，最后卖出 52 张——这就是超发。条件更新让判断发生在行锁内，
     * 第二个请求进来时条件已经不成立，影响行数为 0。</p>
     * <p>返回值含义：1 = 扣减成功；0 = 已抢光或券已下架。</p>
     */
    @Update("""
            UPDATE coupon
               SET claimed_count = claimed_count + 1,
                   updated_at = CURRENT_TIMESTAMP
             WHERE id = #{couponId}
               AND claimed_count < total_stock
               AND status = 1
            """)
    int increaseClaimedCount(@Param("couponId") Long couponId);

    /** 回滚库存，用于领券后续步骤失败时的补偿（如写流水失败） */
    @Update("""
            UPDATE coupon
               SET claimed_count = claimed_count - 1
             WHERE id = #{couponId}
               AND claimed_count > 0
            """)
    int decreaseClaimedCount(@Param("couponId") Long couponId);
}
