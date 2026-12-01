package com.lbscoupon.dto.response;

import lombok.Data;

/**
 * 用户信息。消费者端顶部要显示「我是谁、手里有几张券」。
 */
@Data
public class UserVO {

    private Long id;

    private String nickname;

    /** 脱敏后的手机号，如 138****0001 */
    private String phoneMasked;

    /** 累计领取张数 */
    private Integer claimedCount;

    /** 手里还没用的张数 */
    private Integer unusedCount;

    /** 会员等级（演示用，真实系统由成长值计算） */
    private Integer level;

    private String levelName;
}
