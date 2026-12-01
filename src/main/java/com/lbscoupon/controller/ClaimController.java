package com.lbscoupon.controller;

import com.lbscoupon.common.Result;
import com.lbscoupon.dto.request.ClaimRequest;
import com.lbscoupon.dto.response.ClaimResultVO;
import com.lbscoupon.service.ClaimService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 消费者端：领券。
 */
@RestController
@RequestMapping("/api/coupons")
@RequiredArgsConstructor
public class ClaimController {

    private final ClaimService claimService;

    /**
     * 领取优惠券。
     *
     * <p>示例请求：{@code POST /api/coupons/2/claims}，body：
     * {@code {"userId":1,"lat":23.1245,"lng":113.3615}}</p>
     *
     * <p>示例响应：{@code {"code":0,"message":"成功","data":{"claimId":1,"remainingStock":162,...}}}</p>
     *
     * <p>失败示例：券已抢光 → HTTP 409 + {@code {"code":40902,"message":"该券已被领完"}}</p>
     */
    @PostMapping("/{id}/claims")
    public Result<ClaimResultVO> claim(@PathVariable Long id, @Valid @RequestBody ClaimRequest request) {
        return Result.ok(claimService.claim(id, request.getUserId(), request.getLat(), request.getLng()));
    }
}
