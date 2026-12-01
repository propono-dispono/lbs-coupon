package com.lbscoupon.dto.request;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

/**
 * 管理端新增/编辑商品。
 */
@Data
public class ProductSaveRequest {

    @NotBlank(message = "商品名称不能为空")
    private String name;

    private String sku;

    @NotNull(message = "售价不能为空")
    @Min(value = 0, message = "售价不能为负数")
    private Integer priceCents;

    private String category;

    private Integer status = 1;
}
