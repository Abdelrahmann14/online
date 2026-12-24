package com.online.voucher;

import com.online.voucher.VoucherDtos.CheckResult;
import com.online.voucher.VoucherDtos.RedeemRequest;
import com.online.voucher.VoucherDtos.RedeemResult;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** Redeem a code (lecture or offer). Any authenticated user redeems for themselves. */
@RestController
@RequestMapping("/api/redeem")
public class RedeemController {

    private final RedeemService service;

    public RedeemController(RedeemService service) {
        this.service = service;
    }

    @PostMapping
    public RedeemResult redeem(@AuthenticationPrincipal String userId, @RequestBody RedeemRequest req) {
        return service.redeem(UUID.fromString(userId), req.code());
    }

    /** Check a code without spending it; grade codes come back with the lectures they can open. */
    @PostMapping("/check")
    public CheckResult check(@AuthenticationPrincipal String userId, @RequestBody RedeemRequest req) {
        return service.check(UUID.fromString(userId), req.code());
    }

    /** Buy one lecture: free ones need no body; paid ones send {"code": "..."}. */
    @PostMapping("/lectures/{lectureId}")
    public RedeemResult buyLecture(@AuthenticationPrincipal String userId, @PathVariable UUID lectureId,
                                   @RequestBody(required = false) RedeemRequest req) {
        return service.buyLecture(UUID.fromString(userId), lectureId, req == null ? null : req.code());
    }
}
