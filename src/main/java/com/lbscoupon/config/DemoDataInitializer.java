package com.lbscoupon.config;

import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;

/**
 * 首次启动时灌入演示数据。
 *
 * <p>【为什么不用 spring.sql.init.data-locations 直接配】那个开关只有「每次启动都跑」和「不跑」两种，
 * 每次启动都跑就意味着面试官领过的券、改过的库存，重启一次全被冲掉；不跑则第一次打开是空页面。
 * 这里自己判断一次「门店表是否为空」，为空才灌，既保证首次有数据，又保证后续重启不覆盖。</p>
 *
 * <p>【为什么用 @Profile("!mysql")】data.sql 里用了 DATEADD 这类 H2 函数。
 * 切到真实 MySQL 时数据结构由 DBA 维护，不应该由应用去灌演示数据。</p>
 */
@Component
@Profile("!mysql")
@RequiredArgsConstructor
public class DemoDataInitializer implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoDataInitializer.class);

    private final JdbcTemplate jdbcTemplate;
    private final DataSource dataSource;

    @Override
    public void run(ApplicationArguments args) {
        Integer storeCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM store", Integer.class);
        if (storeCount != null && storeCount > 0) {
            log.info("检测到已有 {} 家门店，跳过演示数据初始化", storeCount);
            return;
        }

        ResourceDatabasePopulator populator = new ResourceDatabasePopulator(
                new ClassPathResource("sql/data.sql"));
        populator.setSqlScriptEncoding("UTF-8");
        populator.execute(dataSource);

        Integer coupons = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM coupon", Integer.class);
        Integer stores = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM store", Integer.class);
        log.info("演示数据初始化完成：{} 家门店，{} 张优惠券", stores, coupons);
    }
}
