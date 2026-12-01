package com.lbscoupon.dto.request;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

/**
 * 管理端新增/编辑门店。
 *
 * <p>经纬度是必填的：LBS 的一切都建立在门店坐标上，没有坐标的门店等于不存在。</p>
 */
@Data
public class StoreSaveRequest {

    @NotBlank(message = "门店名称不能为空")
    private String name;

    private String brand;

    @NotBlank(message = "门店地址不能为空")
    private String address;

    @NotBlank(message = "城市不能为空")
    private String city;

    @NotNull(message = "纬度不能为空")
    @DecimalMin(value = "-90.0", message = "纬度必须在 -90 到 90 之间")
    @DecimalMax(value = "90.0", message = "纬度必须在 -90 到 90 之间")
    private Double lat;

    @NotNull(message = "经度不能为空")
    @DecimalMin(value = "-180.0", message = "经度必须在 -180 到 180 之间")
    @DecimalMax(value = "180.0", message = "经度必须在 -180 到 180 之间")
    private Double lng;

    private String phone;

    private Integer status = 1;
}
