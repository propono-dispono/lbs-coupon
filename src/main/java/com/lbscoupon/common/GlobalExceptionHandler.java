package com.lbscoupon.common;

import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.stream.Collectors;

/**
 * 全局异常处理。
 *
 * <p>【为什么要这一层】如果每个 Controller 自己 try-catch，一是代码重复，二是总有一天会漏掉一个，
 * 漏掉的那个就会把 Java 堆栈直接吐给浏览器——既难看，又泄露了包名、类名、SQL 结构这些内部信息。
 * 统一在这里兜住，客户端永远只看到规范化的 {code, message, data}。</p>
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    /** 业务异常：Service 主动抛的，属于「预期内的失败」，只记 warn 不打堆栈 */
    @ExceptionHandler(BusinessException.class)
    public ResponseEntity<Result<Void>> handleBusiness(BusinessException ex, HttpServletRequest request) {
        log.warn("业务异常 {} {} -> [{}] {}", request.getMethod(), request.getRequestURI(),
                ex.getErrorCode().getCode(), ex.getMessage());
        return ResponseEntity.status(ex.getErrorCode().getHttpStatus())
                .body(Result.fail(ex.getErrorCode(), ex.getMessage()));
    }

    /** @Valid 校验失败：把第一个字段错误拼成一句人话，别把整个 FieldError 对象丢给前端 */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Result<Void>> handleValidation(MethodArgumentNotValidException ex) {
        String detail = ex.getBindingResult().getFieldErrors().stream()
                .map(FieldError::getDefaultMessage)
                .collect(Collectors.joining("；"));
        return ResponseEntity.status(400).body(Result.fail(ErrorCode.INVALID_ARGUMENT, detail));
    }

    /** 少了必填的查询参数，比如 /api/coupons/nearby 没带 lat */
    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<Result<Void>> handleMissingParam(MissingServletRequestParameterException ex) {
        return ResponseEntity.status(400)
                .body(Result.fail(ErrorCode.INVALID_ARGUMENT, "缺少必要参数：" + ex.getParameterName()));
    }

    /** 参数类型不对，比如 lat=abc */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<Result<Void>> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        return ResponseEntity.status(400)
                .body(Result.fail(ErrorCode.INVALID_ARGUMENT, "参数 " + ex.getName() + " 的格式不正确"));
    }

    /** 兜底：非预期异常一律 500，日志里打完整堆栈，但响应里绝不带细节 */
    /**
     * 静态资源不存在。
     *
     * <p>【为什么要单独处理】最典型的是浏览器自动请求的 /favicon.ico。
     * 它会被下面的兜底处理器接住，然后打一整段 ERROR 堆栈——但这不是错误，
     * 只是浏览器在要一个我们没提供的图标。结果是启动后日志被 favicon 的堆栈刷满，
     * 真正的问题反而看不见。这里降级为 debug，并返回语义正确的 404。</p>
     */
    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<Result<Void>> handleNoResource(NoResourceFoundException ex,
                                                         HttpServletRequest request) {
        log.debug("静态资源不存在 {} {}", request.getMethod(), request.getRequestURI());
        return ResponseEntity.status(404).body(Result.fail(ErrorCode.NOT_FOUND));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Result<Void>> handleUnexpected(Exception ex, HttpServletRequest request) {
        log.error("未处理异常 {} {}", request.getMethod(), request.getRequestURI(), ex);
        return ResponseEntity.status(500).body(Result.fail(ErrorCode.INTERNAL_ERROR));
    }
}
