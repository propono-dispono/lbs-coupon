package com.lbscoupon.dto.response;

import com.lbscoupon.domain.entity.Coupon;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.util.List;

/**
 * 管理端的券视图：券本身的全部字段 + 它绑定的门店与商品。
 *
 * <p>【为什么继承实体】管理端要展示库存、已领数量、时间这些全部字段，
 * 再抄一遍就是二十行 getter 的复制粘贴，改字段时两边必然不同步。</p>
 */
@Data
@EqualsAndHashCode(callSuper = true)
public class AdminCouponVO extends Coupon {

    private List<Long> storeIds;

    private List<Long> productIds;

    /** 门店名称，管理端列表直接显示「天河公园店 等 3 家」 */
    private List<String> storeNames;

    private List<String> productNames;
}
