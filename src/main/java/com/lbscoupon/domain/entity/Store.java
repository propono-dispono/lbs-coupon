package com.lbscoupon.domain.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 门店。LBS 检索的主体，必须有经纬度。
 */
@Data
@TableName("store")
public class Store {

    @TableId(type = IdType.AUTO)
    private Long id;

    /** 门店名称，如「天河公园店」 */
    private String name;

    /** 品牌，如「星际咖啡」 */
    private String brand;

    /** 详细地址，列表里展示给用户看 */
    private String address;

    private String city;

    /** 纬度：北纬为正，广州约 23.12 */
    private Double lat;

    /** 经度：东经为正，广州约 113.36 */
    private Double lng;

    private String phone;

    /** 营业时间，格式 "HH:mm-HH:mm"，如 "07:00-22:00" */
    private String businessHours;

    /** 门店简介 */
    private String intro;

    /** 1 营业中 / 0 停业。停业门店不参与附近发券 */
    private Integer status;

    private LocalDateTime createdAt;

    private LocalDateTime updatedAt;
}
