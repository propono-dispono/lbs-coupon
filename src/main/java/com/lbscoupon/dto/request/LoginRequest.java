package com.lbscoupon.dto.request;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

/**
 * 管理端登录请求。
 *
 * <p>示例：{@code {"username":"admin","password":"123456"}}</p>
 */
@Data
public class LoginRequest {

    @NotBlank(message = "请输入账号")
    private String username;

    @NotBlank(message = "请输入密码")
    private String password;
}
