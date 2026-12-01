package com.lbscoupon.dto.request;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 管理端新增/编辑券的请求体。
 *
 * <p>【为什么 storeIds 和 productIds 放在同一个请求里】管理端保存券时，券本身、可用门店、可用商品
 * 是一个整体操作。分成三个接口的话，前端要处理「券存了但门店没存成功」这种中间态，
 * 还得额外做一个回滚逻辑。放一个请求里，服务端一个事务搞定。</p>
 */
@Data
public class CouponSaveRequest {

    @NotBlank(message = "券标题不能为空")
    private String title;

    /** CASH / DISCOUNT / THRESHOLD */
    @NotBlank(message = "券类型不能为空")
    private String type;

    /** 代金/满减金额（分） */
    private Integer faceValueCents;

    /** 折扣基点，8500 = 8.5 折 */
    private Integer discountBp;

    /** 门槛（分），0 为无门槛 */
    private Integer thresholdCents = 0;

    @NotNull(message = "开始时间不能为空")
    private LocalDateTime startAt;

    @NotNull(message = "结束时间不能为空")
    private LocalDateTime endAt;

    @NotNull(message = "库存不能为空")
    @Min(value = 1, message = "库存至少为 1")
    private Integer totalStock;

    @Min(value = 1, message = "每人限领至少为 1")
    private Integer perUserLimit = 1;

    /** ALL / STORE / PRODUCT */
    @NotBlank(message = "适用范围不能为空")
    private String scope;

    private Integer status = 1;

    private String description;

    /** 可用门店 id 列表。scope=STORE/PRODUCT 时必填至少一个 */
    private List<Long> storeIds;

    /** 可用商品 id 列表。scope=PRODUCT 时必填至少一个 */
    private List<Long> productIds;
}
