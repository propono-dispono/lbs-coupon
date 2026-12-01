package com.lbscoupon.domain.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 商品。券的适用范围可以精确到单品。
 */
@Data
@TableName("product")
public class Product {

    @TableId(type = IdType.AUTO)
    private Long id;

    private String name;

    /** 商品编码，管理端用来对齐 ERP */
    private String sku;

    /** 售价（分） */
    private Integer priceCents;

    private String category;

    private Integer status;

    private LocalDateTime createdAt;
}
