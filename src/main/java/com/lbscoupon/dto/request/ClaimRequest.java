package com.lbscoupon.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

/**
 * 领券请求体。
 *
 * <p>示例：{@code {"userId": 1, "lat": 23.1245, "lng": 113.3615}}</p>
 * <p>lat / lng 可以不传（用户没授权定位时），但传了就会校验「券是否在可达范围内」。</p>
 */
@Data
public class ClaimRequest {

    @NotNull(message = "userId 不能为空")
    private Long userId;

    /** 领取时的位置，用于二次校验是否真的在可用门店附近 */
    private Double lat;

    private Double lng;
}
