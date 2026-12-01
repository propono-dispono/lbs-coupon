package com.lbscoupon.dto.response;

import lombok.Data;

import java.time.LocalDateTime;

/**
 * 领券结果。
 */
@Data
public class ClaimResultVO {

    private Long claimId;
    private Long couponId;
    private String couponTitle;

    /** 领取后这张券的剩余库存，前端可以就地刷新「还剩 N 张」 */
    private Integer remainingStock;

    private Long storeId;
    private String storeName;

    private LocalDateTime claimedAt;
}
