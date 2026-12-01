package com.lbscoupon.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.lbscoupon.common.BusinessException;
import com.lbscoupon.common.ErrorCode;
import com.lbscoupon.domain.entity.AppUser;
import com.lbscoupon.domain.entity.CouponClaim;
import com.lbscoupon.domain.mapper.AppUserMapper;
import com.lbscoupon.domain.mapper.CouponClaimMapper;
import com.lbscoupon.dto.response.LoginVO;
import com.lbscoupon.dto.response.UserVO;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

/**
 * 用户与登录。
 *
 * <p>【登录设计取舍】作业要求「消费者登录后查看个人信息」，但没要求完整账号体系。
 * 这里做的是「昵称即账号」：输一个昵称，服务端查有没有这个人，没有就建一个。
 * 好处是面试官打开页面输个名字就能进，不用记密码；代价是没有身份验证，
 * 任何人都能顶别人的昵称。真实系统必须换成密码/验证码 + JWT 验签。</p>
 */
@Service
@RequiredArgsConstructor
public class UserService {

    private static final Logger log = LoggerFactory.getLogger(UserService.class);

    private final AppUserMapper appUserMapper;
    private final CouponClaimMapper couponClaimMapper;

    /**
     * 昵称登录：存在则登录，不存在则自动注册。
     *
     * <p>示例：入参 {@code "沈行知"} → 若库里有则返回其 userId，否则新建一条并返回新 id。</p>
     */
    @Transactional
    public LoginVO loginOrRegister(String rawNickname) {
        String nickname = rawNickname == null ? "" : rawNickname.trim();
        if (nickname.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_ARGUMENT, "请输入昵称");
        }
        if (nickname.length() > 20) {
            throw new BusinessException(ErrorCode.INVALID_ARGUMENT, "昵称最长 20 个字符");
        }

        AppUser user = appUserMapper.selectOne(new LambdaQueryWrapper<AppUser>()
                .eq(AppUser::getNickname, nickname)
                .last("LIMIT 1"));

        boolean isNew = false;
        if (user == null) {
            user = new AppUser();
            user.setNickname(nickname);
            appUserMapper.insert(user);
            isNew = true;
            log.info("新用户注册：id={} nickname={}", user.getId(), nickname);
        }

        LoginVO vo = new LoginVO();
        vo.setUserId(user.getId());
        vo.setNickname(nickname);
        // token 只是给前端存的一个标识，服务端不解析它
        vo.setToken("u" + user.getId() + "-" + System.currentTimeMillis()
                + "-" + UUID.randomUUID().toString().substring(0, 6));
        vo.setProfile(profile(user.getId()));
        log.info("用户登录：id={} nickname={} 新用户={}", user.getId(), nickname, isNew);
        return vo;
    }

    public UserVO profile(Long userId) {
        AppUser user = appUserMapper.selectById(userId);
        if (user == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "用户不存在");
        }

        int claimed = couponClaimMapper.selectCount(new LambdaQueryWrapper<CouponClaim>()
                .eq(CouponClaim::getUserId, userId)).intValue();

        int unused = couponClaimMapper.selectCount(new LambdaQueryWrapper<CouponClaim>()
                .eq(CouponClaim::getUserId, userId)
                .eq(CouponClaim::getStatus, "UNUSED")).intValue();

        UserVO vo = new UserVO();
        vo.setId(user.getId());
        vo.setNickname(user.getNickname());
        vo.setPhoneMasked(mask(user.getPhone()));
        vo.setClaimedCount(claimed);
        vo.setUnusedCount(unused);
        int level = claimed >= 5 ? 3 : (claimed >= 2 ? 2 : 1);
        vo.setLevel(level);
        vo.setLevelName(level == 3 ? "金卡会员" : (level == 2 ? "银卡会员" : "普通会员"));
        return vo;
    }

    /** 管理端：用户列表（含持券数），按持券数倒序 */
    public List<UserVO> listAll() {
        List<AppUser> users = appUserMapper.selectList(
                new LambdaQueryWrapper<AppUser>().orderByAsc(AppUser::getId));
        return users.stream().map(u -> {
            try {
                return profile(u.getId());
            } catch (Exception ex) {
                return null;
            }
        }).filter(java.util.Objects::nonNull)
                .sorted((a, b) -> Integer.compare(
                        b.getClaimedCount() == null ? 0 : b.getClaimedCount(),
                        a.getClaimedCount() == null ? 0 : a.getClaimedCount()))
                .toList();
    }

    /** 手机号脱敏：138-0000-0001 -> 138****0001。手机号属于隐私，接口不该原样返回 */
    private String mask(String phone) {
        if (phone == null || phone.isBlank()) {
            return null;
        }
        String digits = phone.replaceAll("[^0-9]", "");
        if (digits.length() < 7) {
            return phone;
        }
        return digits.substring(0, 3) + "****" + digits.substring(digits.length() - 4);
    }
}
