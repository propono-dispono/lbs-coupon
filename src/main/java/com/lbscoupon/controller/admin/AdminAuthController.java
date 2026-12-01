package com.lbscoupon.controller.admin;

import com.lbscoupon.common.BusinessException;
import com.lbscoupon.common.ErrorCode;
import com.lbscoupon.common.Result;
import com.lbscoupon.config.AppProperties;
import com.lbscoupon.dto.request.LoginRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 管理端登录。
 *
 * <p>【为什么只做账号密码换令牌，不做完整 JWT 体系】这份作业的重点是 LBS 匹配与券模型，
 * 登录只承担「门禁」职责：挡住不认识管理端的人。校验通过后发放的是配置里的固定令牌，
 * 后续接口仍靠 {@code X-Admin-Token} 鉴权，链路简单、能讲清楚。</p>
 *
 * <p>【安全说明】密码在配置文件里，未做加密与失败次数限制。这在演示环境可以接受，
 * 但真实系统必须换成「密码加盐哈希 + 登录失败锁定 + JWT 短时效」。这一点在设计文档里有写。</p>
 */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminAuthController {

    private static final Logger log = LoggerFactory.getLogger(AdminAuthController.class);

    private final AppProperties appProperties;

    /**
     * 登录并换取令牌。
     *
     * <p>示例请求：{@code {"username":"admin","password":"123456"}}</p>
     * <p>示例响应：{@code {"code":0,"data":{"token":"dev-admin-token-change-me","username":"admin"}}}</p>
     * <p>失败示例：密码错误 → HTTP 401 + {@code {"code":40101,"message":"账号或密码错误"}}</p>
     */
    @PostMapping("/login")
    public Result<Map<String, Object>> login(@Valid @RequestBody LoginRequest request) {
        boolean ok = appProperties.getAdminUsername().equals(request.getUsername())
                && appProperties.getAdminPassword().equals(request.getPassword());
        if (!ok) {
            log.warn("管理端登录失败，账号={}", request.getUsername());
            // 不区分「账号不存在」和「密码错误」，避免被用来枚举账号
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "账号或密码错误");
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("token", appProperties.getAdminToken());
        body.put("username", request.getUsername());
        body.put("expiresIn", 0);
        log.info("管理端登录成功，账号={}", request.getUsername());
        return Result.ok(body);
    }
}
