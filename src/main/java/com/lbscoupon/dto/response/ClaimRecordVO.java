package com.lbscoupon.dto.response;

import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 持券记录（管理端）。
 *
 * <p>面试展示的重点：能一眼看出「谁、在什么时候、领了哪张券、去的哪家店、还能不能用」，
 * 以及这张券关联了哪些商品。</p>
 */
@Data
public class ClaimRecordVO {

    private Long id;

    private Long userId;

    private String userNickname;

    private String phoneMasked;

    private Long couponId;

    private String couponTitle;

    /** 券面额文案，如「满 30 减 8」 */
    private String couponValueLabel;

    private Long storeId;

    private String storeName;

    private String storeAddress;

    /** 门店营业时间，方便判断「现在去能不能用」 */
    private String storeBusinessHours;

    private LocalDateTime claimedAt;

    /** UNUSED / USED / EXPIRED */
    private String status;

    private String statusLabel;

    /** 这张券的可用商品（限商品券才有） */
    private List<String> productNames;
}
