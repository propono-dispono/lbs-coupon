package com.lbscoupon.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

/**
 * 昵称登录请求（消费者端）。
 *
 * <p>示例：{@code {"nickname":"沈行知"}}</p>
 *
 * <p>【为什么是昵称免密】作业要求「消费者登录后查看个人信息」，但没要求账号体系。
 * 用昵称登录能在保证「领券记录归属到具体人」的同时，把演示成本压到最低——
 * 面试官打开页面输个名字就能进，不用记密码。</p>
 *
 * <p>注意与管理端的 {@link LoginRequest} 区分：那个是 admin + 密码，这个是消费者昵称。</p>
 */
@Data
public class NicknameLoginRequest {

    @NotBlank(message = "请输入昵称")
    @Size(max = 20, message = "昵称最长 20 个字符")
    private String nickname;
}
