package com.lbscoupon.common;

import lombok.Getter;

/**
 * 统一响应结构。
 *
 * <p>【为什么固定成 code / message / data 三段】前端只需要写一个拦截器判断 code 是否为 0，
 * 不用为每个接口写一套错误处理。data 为 null 时前端也不会拿到 undefined 崩溃。</p>
 *
 * <p>示例（成功）：{@code {"code":0,"message":"成功","data":{"total":3,"items":[...]}}}</p>
 * <p>示例（失败）：{@code {"code":40902,"message":"该券已被领完","data":null}}</p>
 */
@Getter
public class Result<T> {

    private final int code;
    private final String message;
    private final T data;

    private Result(int code, String message, T data) {
        this.code = code;
        this.message = message;
        this.data = data;
    }

    public static <T> Result<T> ok(T data) {
        return new Result<>(ErrorCode.OK.getCode(), ErrorCode.OK.getMessage(), data);
    }

    public static Result<Void> ok() {
        return new Result<>(ErrorCode.OK.getCode(), ErrorCode.OK.getMessage(), null);
    }

    public static <T> Result<T> fail(ErrorCode errorCode) {
        return new Result<>(errorCode.getCode(), errorCode.getMessage(), null);
    }

    public static <T> Result<T> fail(ErrorCode errorCode, String message) {
        return new Result<>(errorCode.getCode(), message, null);
    }
}
