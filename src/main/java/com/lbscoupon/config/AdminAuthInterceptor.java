package com.lbscoupon.config;

import com.lbscoupon.common.BusinessException;
import com.lbscoupon.common.ErrorCode;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * 管理端鉴权拦截器。
 *
 * <p>【为什么用固定令牌而不是登录 + JWT】这份作业的考点是 LBS 匹配与券模型，
 * 不是登录体系。上登录页会引入用户表、密码加密、令牌刷新等一堆与本作业无关的代码，
 * 反而稀释重点。固定令牌足够表达「管理端与用户端是两个不同的入口」。</p>
 *
 * <p>【为什么必须做这件事】管理端接口能直接改券和库存，部署到公网后如果没有校验，
 * 任何人构造一个 POST 就能把你的演示数据清空。这不是过度设计，是最低限度的防护。</p>
 */
@Component
@RequiredArgsConstructor
public class AdminAuthInterceptor implements HandlerInterceptor {

    public static final String HEADER = "X-Admin-Token";

    private final AppProperties appProperties;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String token = request.getHeader(HEADER);
        if (token == null || token.isBlank() || !token.equals(appProperties.getAdminToken())) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "管理端令牌缺失或不正确");
        }
        return true;
    }
}
