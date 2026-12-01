package com.lbscoupon.config;

import com.fasterxml.jackson.datatype.jsr310.deser.LocalDateTimeDeserializer;
import com.fasterxml.jackson.datatype.jsr310.ser.LocalDateTimeSerializer;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * Jackson 时间格式统一。
 *
 * <p>【为什么单独写这个】配置文件里的 {@code spring.jackson.date-format} 只对
 * {@code java.util.Date} 生效，对 {@code LocalDateTime} 无效——它由 JavaTimeModule 接管，
 * 默认输出 ISO-8601（{@code 2026-12-01T20:05:32.595314}）。
 * 结果就是「配了格式但没生效」，前端还得自己把 T 换成空格。</p>
 *
 * <p>这里直接注册 LocalDateTime 的序列化/反序列化器，接口返回统一为
 * {@code 2026-12-01 20:05:32}，前端不用再做字符串处理。</p>
 */
@Configuration
public class JacksonConfig {

    private static final String DATE_TIME_PATTERN = "yyyy-MM-dd HH:mm:ss";

    @Bean
    public Jackson2ObjectMapperBuilderCustomizer localDateTimeCustomizer() {
        DateTimeFormatter formatter = DateTimeFormatter.ofPattern(DATE_TIME_PATTERN);
        return builder -> {
            builder.serializers(new LocalDateTimeSerializer(formatter));
            builder.deserializers(new LocalDateTimeDeserializer(formatter));
        };
    }
}
