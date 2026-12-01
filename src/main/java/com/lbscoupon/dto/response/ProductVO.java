package com.lbscoupon.dto.response;

import lombok.Data;

/**
 * 商品信息。
 */
@Data
public class ProductVO {

    private Long id;
    private String name;
    private String sku;

    /** 售价（分） */
    private Integer priceCents;

    /** 展示用价格文案，如「¥28.00」 */
    private String priceText;

    private String category;
    private Integer status;
}
