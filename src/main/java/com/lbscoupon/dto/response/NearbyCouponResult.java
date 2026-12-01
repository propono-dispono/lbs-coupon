package com.lbscoupon.dto.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

/**
 * 附近券查询结果。
 *
 * <p>【为什么要包一层而不是直接返回数组】前端要显示「5 公里内共 4 张券」，
 * 需要知道服务端实际用的半径——因为前端传的可能被截断了（比如传 999 被降到 20）。
 * 把圆心和半径一起返回，前端显示的数字就永远是准的，不会出现「传了 5 公里却按 20 公里算」的误会。</p>
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class NearbyCouponResult {

    private double lat;
    private double lng;

    /** 服务端实际生效的半径（公里） */
    private double radiusKm;

    private int total;

    private List<NearbyCouponVO> items;
}
