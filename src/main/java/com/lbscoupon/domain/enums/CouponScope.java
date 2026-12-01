package com.lbscoupon.domain.enums;

/**
 * 券的适用范围。
 *
 * <p>【为什么要分三种】这是「券-门店-商品」模型的核心：</p>
 * <ul>
 *   <li>ALL：全场通用，不建关联记录，任何有门店的地方都能看到——适合拉新券；</li>
 *   <li>STORE：绑定若干门店，只有附近存在这些门店时才出现——这是 LBS 匹配的主要场景；</li>
 *   <li>PRODUCT：除了限定门店，还限定商品，比如「生椰拿铁 5 折」。</li>
 * </ul>
 * <p>如果只有 ALL 一种，就没法做「限这家店」，LBS 也就无从谈起。</p>
 */
public enum CouponScope {

    /** 全场通用 */
    ALL,

    /** 限指定门店 */
    STORE,

    /** 限指定门店的指定商品 */
    PRODUCT
}
