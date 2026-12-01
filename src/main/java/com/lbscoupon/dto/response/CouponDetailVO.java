package com.lbscoupon.dto.response;

import lombok.Data;
import lombok.EqualsAndHashCode;

import java.util.List;

/**
 * 券详情：在卡片信息基础上，加上可用商品清单。
 *
 * <p>【为什么用继承而不是再写一遍字段】详情页展示的就是卡片上的那套信息加商品列表，
 * 重复定义二十个字段容易两边不一致——改了一个忘了另一个，前端就会拿到 null。</p>
 */
@Data
@EqualsAndHashCode(callSuper = true)
public class CouponDetailVO extends NearbyCouponVO {

    /** 适用的商品清单，scope=PRODUCT 时才有；scope=STORE/ALL 时为空表示全场通用 */
    private List<ProductVO> products;
}
