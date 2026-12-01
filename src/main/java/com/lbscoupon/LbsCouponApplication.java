package com.lbscoupon;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

import java.util.TimeZone;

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
        /*
         * 固定时区，必须在 Spring 启动之前设置。
         *
         * 【为什么必须做】券的生效/失效用的都是 LocalDateTime.now()，
         * 它取的是 JVM 默认时区。部署到 UTC 的服务器上（Docker 镜像默认多为 UTC），
         * 「今天到期」的券会提前 8 小时失效，用户明明在有效期内却提示已过期，
         * 而且这种 bug 在本地开发时永远复现不出来。
         */
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"));
        SpringApplication.run(LbsCouponApplication.class, args);
    }
}
