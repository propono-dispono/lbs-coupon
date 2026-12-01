package com.lbscoupon.dto.response;

import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 附近可领券的卡片数据。
 *
 * <p>【为什么把「最近门店」和「距离」直接放在券上】前端列表要显示「距你 1.2 公里 · 天河公园店」，
 * 如果只返回券本身，前端还得再发一次请求查门店，列表页就会闪一下。
 * 由后端一次算完，前端渲染即可——这也是「距离匹配发生在服务端」的直接体现。</p>
 */
@Data
public class NearbyCouponVO {

    private Long id;
    private String title;

    /** 原始类型 CASH / DISCOUNT / THRESHOLD */
    private String type;

    /** 展示用类型名，如「满减券」 */
    private String typeLabel;

    /** 展示用面额文案，如「¥10」「5 折」「满 30 减 8」 */
    private String valueLabel;

    private Integer thresholdCents;
    private Integer faceValueCents;
    private Integer discountBp;

    private String scope;
    private String scopeLabel;
    private String description;

    private LocalDateTime startAt;
    private LocalDateTime endAt;

    /** 距过期还有几天。0 = 今天到期，null = 无结束时间 */
    private Long daysLeft;

    /** 有效期文案，如「剩 15 天」「今天到期」，前端直接渲染 */
    private String validLabel;

    private Integer totalStock;
    private Integer claimedCount;
    private Integer remainingStock;

    /** 该券在我附近的可达门店中，最近的那家的距离（米）。LBS 排序就按它来 */
    private Double nearestDistanceMeters;
    private String nearestDistanceText;

    /** 最近的那家门店名称 */
    private String nearestStoreName;

    /** 这张券在我附近有几家可用门店 */
    private Integer availableStoreCount;

    /** 我附近所有可用的门店（已按距离升序），详情页和地图打点用 */
    private List<StoreDistanceVO> availableStores;

    /** 当前用户已领几张（未登录为 0） */
    private Integer claimedByMe;

    /** 每人限领张数，前端展示「每人限领 1 张」用 */
    private Integer perUserLimit;

    /** 当前用户是否还能领（库存、限领、有效期都满足） */
    private Boolean claimable;

    /** 不能领时的原因，前端直接展示 */
    private String unclaimableReason;
}
