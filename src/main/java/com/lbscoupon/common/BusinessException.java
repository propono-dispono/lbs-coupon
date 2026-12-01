package com.lbscoupon.common;

import lombok.Getter;

/**
 * 业务异常。
 *
 * <p>【为什么单独建一个异常类】Service 层不关心 HTTP，它只知道「业务上不允许」。
 * 抛出这个异常，由全局处理器翻译成对应的 HTTP 状态码和 JSON，
 * 这样 Service 里既不用写 ResponseEntity，也不用 try-catch 到处包。</p>
 *
 * <p>【为什么带 ErrorCode 而不是只带字符串】错误码是给程序看的（前端做分支），
 * 消息是给人看的（可以直接改文案、以后做国际化），两者必须分开。</p>
 */
@Getter
public class BusinessException extends RuntimeException {

    private final ErrorCode errorCode;

    public BusinessException(ErrorCode errorCode) {
        super(errorCode.getMessage());
        this.errorCode = errorCode;
    }

    public BusinessException(ErrorCode errorCode, String message) {
        super(message);
        this.errorCode = errorCode;
    }
}
