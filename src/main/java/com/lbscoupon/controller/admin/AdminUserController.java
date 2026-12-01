package com.lbscoupon.controller.admin;

import com.lbscoupon.common.Result;
import com.lbscoupon.dto.response.ClaimRecordVO;
import com.lbscoupon.dto.response.UserVO;
import com.lbscoupon.service.AdminClaimService;
import com.lbscoupon.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 管理端：用户列表与持券记录。
 */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminUserController {

    private final UserService userService;
    private final AdminClaimService adminClaimService;

    /**
     * 用户列表（含持券数），需要 X-Admin-Token。
     *
     * <p>示例：{@code GET /api/admin/users}</p>
     */
    @GetMapping("/users")
    public Result<List<UserVO>> users() {
        return Result.ok(userService.listAll());
    }

    /**
     * 持券记录查询。
     *
     * <p>示例：</p>
     * <ul>
     *   <li>全部：{@code GET /api/admin/claims}</li>
     *   <li>按用户：{@code GET /api/admin/claims?userId=1}</li>
     *   <li>按券：{@code GET /api/admin/claims?couponId=2}</li>
     * </ul>
     */
    @GetMapping("/claims")
    public Result<List<ClaimRecordVO>> claims(
            @RequestParam(required = false) Long userId,
            @RequestParam(required = false) Long couponId) {
        return Result.ok(adminClaimService.list(userId, couponId));
    }
}
