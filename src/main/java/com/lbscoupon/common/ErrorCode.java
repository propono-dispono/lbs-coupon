package com.lbscoupon.common;

import lombok.Getter;

/**
 * 业务错误码。
 *
 * <p>【为什么要有独立的错误码】如果只返回 HTTP 状态码，前端拿到 409 没法区分
 * 「库存抢光」和「超过限领」——这两种情况给用户的提示完全不同。有了 code，
 * 前端可以精确地弹不同文案，而不是一律「操作失败」。</p>
 *
 * <p>编码规则：前 3 位是 HTTP 状态码，后 2 位是同状态码下的业务序号。
 * 这样运维看日志时，光凭 code 就知道该按什么严重程度处理。</p>
 */
@Getter
public enum ErrorCode {

    OK(0, "成功", 200),

    INVALID_ARGUMENT(40001, "请求参数不合法", 400),

    UNAUTHORIZED(40101, "未授权的访问", 401),

    NOT_FOUND(40401, "资源不存在", 404),

    /** 券的有效期不覆盖当前时间 */
    COUPON_EXPIRED(40901, "该券已过期或在未开始状态", 409),
    /** 库存已清零 */
    STOCK_EMPTY(40902, "该券已被领完", 409),
    /** 超过每人限领张数 */
    CLAIM_LIMIT(40903, "已达到该券的领取上限", 409),
    /** 当前位置不在券的可用门店范围内 */
    OUT_OF_RANGE(40904, "该券不在您附近的可用门店范围内", 409),
    /** 券本身被下架 */
    COUPON_OFFLINE(40905, "该券已下架", 409),

    INTERNAL_ERROR(50000, "服务器开小差了，请稍后再试", 500);

    private final int code;
    private final String message;
    private final int httpStatus;

    ErrorCode(int code, String message, int httpStatus) {
        this.code = code;
        this.message = message;
        this.httpStatus = httpStatus;
    }
}
