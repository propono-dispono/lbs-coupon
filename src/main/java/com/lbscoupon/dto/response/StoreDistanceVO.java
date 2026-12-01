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

    /** 联系电话 */
    private String phone;

    /** 营业时间，如 "07:00-22:00" */
    private String businessHours;

    /** 此刻是否在营业时间内。用户最关心的其实是「现在去能不能用」 */
    private Boolean openNow;

    /** 门店简介 */
    private String intro;

    /** 距离用户的精确距离（米），保留 1 位小数由前端处理 */
    private Double distanceMeters;

    /** 已经格式化好的距离文案，如「980 米」「3.99 公里」，前端直接渲染 */
    private String distanceText;

    /** 简化构造：只要基本信息与距离（搜索建议、我的券等场景用） */
    public StoreDistanceVO(Long id, String name, String address,
                           Double lat, Double lng, Double distanceMeters, String distanceText) {
        this.id = id;
        this.name = name;
        this.address = address;
        this.lat = lat;
        this.lng = lng;
        this.distanceMeters = distanceMeters;
        this.distanceText = distanceText;
    }
}
