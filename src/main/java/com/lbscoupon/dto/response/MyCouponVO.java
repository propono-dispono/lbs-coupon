package com.lbscoupon.dto.response;

import lombok.Data;

import java.time.LocalDateTime;

/**
 * 「我的券」列表项。
 */
@Data
public class MyCouponVO {

    private Long claimId;
    private Long couponId;
    private String title;
    private String valueLabel;
    private String typeLabel;
    private String status;
    private String statusLabel;
    private String storeName;
    private LocalDateTime claimedAt;
    private LocalDateTime endAt;
}
