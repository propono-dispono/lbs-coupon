package com.lbscoupon;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * 启动入口。
 *
 * <p>【为什么 @MapperScan 写在这里】Mapper 接口没有实现类，靠 MyBatis 在启动时扫描并生成代理对象。
 * 不写这行就得在每个 Mapper 上逐个加 @Mapper，接口一多容易漏，漏了的表现是启动成功但一调就报
 * "Invalid bound statement"，排查起来很绕。</p>
 */
@SpringBootApplication
@MapperScan("com.lbscoupon.domain.mapper")
public class LbsCouponApplication {

    public static void main(String[] args) {
        SpringApplication.run(LbsCouponApplication.class, args);
    }
}
