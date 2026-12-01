package com.lbscoupon.dto.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 门店 + 距离，用于「附近门店」列表和券详情里的可用门店。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class StoreDistanceVO {

    private Long id;
    private String name;
    private String address;
    private Double lat;
    private Double lng;

    /** 距离用户的精确距离（米），保留 1 位小数由前端处理 */
    private Double distanceMeters;

    /** 已经格式化好的距离文案，如「980 米」「3.99 公里」，前端直接渲染 */
    private String distanceText;
}
