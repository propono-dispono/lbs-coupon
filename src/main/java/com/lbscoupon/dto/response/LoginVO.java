package com.lbscoupon.dto.response;

import lombok.Data;

/**
 * 登录结果。
 *
 * <p>返回 token 是为了让前端有一个「已登录」的凭据可以存下来，
 * 后续请求不必每次再问用户是谁。当前实现里 token 只作为本地标识，
 * 服务端不校验它——真实系统这里应该换成 JWT 并在拦截器里验签。</p>
 */
@Data
public class LoginVO {

    private Long userId;

    private String nickname;

    /** 客户端本地凭证，形如 "u1-1733040000000-a1b2c3" */
    private String token;

    private UserVO profile;
}
