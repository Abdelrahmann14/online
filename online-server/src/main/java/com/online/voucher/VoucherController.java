package com.online.voucher;

import com.online.voucher.VoucherDtos.BatchSummary;
import com.online.voucher.VoucherDtos.GenerateRequest;
import com.online.voucher.VoucherDtos.GenerateResult;
import com.online.voucher.VoucherDtos.VoucherAudit;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/vouchers")
public class VoucherController {

    private final VoucherService service;

    public VoucherController(VoucherService service) {
        this.service = service;
    }

    @PostMapping("/generate")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_create:vouchers')")
    public GenerateResult generate(@Valid @RequestBody GenerateRequest req, Principal principal) {
        return service.generate(req, principal != null ? principal.getName() : "system");
    }

    @GetMapping("/batches")
    @PreAuthorize("hasAuthority('PERM_read:vouchers')")
    public org.springframework.data.domain.Page<BatchSummary> batches(
            @org.springframework.data.web.PageableDefault(size = 20) org.springframework.data.domain.Pageable pageable) {
        return service.listBatches(pageable);
    }

    @GetMapping("/batches/{id}/codes")
    @PreAuthorize("hasAuthority('PERM_read:vouchers')")
    public List<VoucherAudit> codes(@PathVariable UUID id) {
        return service.batchAudit(id);
    }

    /** Code history: who generated each code and when, who used it, when, on which lecture / course / grade. */
    @GetMapping("/codes")
    @PreAuthorize("hasAuthority('PERM_read:vouchers')")
    public org.springframework.data.domain.Page<VoucherAudit> audit(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String status,
            @RequestParam(name = "grade_id", required = false) UUID gradeId,
            @RequestParam(name = "created_by", required = false) String createdBy,
            @RequestParam(name = "offer_id", required = false) UUID offerId,
            @RequestParam(name = "batch_id", required = false) UUID batchId,
            /* Creation day range, inclusive, in Egypt time. */
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate from,
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate to,
            @org.springframework.data.web.PageableDefault(size = 20) org.springframework.data.domain.Pageable pageable) {
        return service.audit(new VoucherService.CodeFilter(q, status, gradeId, createdBy, offerId, batchId,
                dayStart(from), dayStart(to == null ? null : to.plusDays(1))), pageable);
    }

    /** Stops one unused code: it is refused at redeem from now on. */
    @PostMapping("/{id}/void")
    @PreAuthorize("hasAuthority('PERM_void:vouchers')")
    public VoucherDtos.VoucherAudit voidOne(@PathVariable UUID id, Principal principal) {
        return service.voidOne(id, principal != null ? principal.getName() : "system");
    }

    /** «إيقاف الكل»: stops every unused code matching the filters (all pages). */
    @PostMapping("/void")
    @PreAuthorize("hasAuthority('PERM_void:vouchers')")
    public VoucherDtos.VoidResult voidMatching(@RequestBody VoucherDtos.VoidFilter f, Principal principal) {
        int n = service.voidMatching(new VoucherService.CodeFilter(f.q(), "unused", f.grade_id(), f.created_by(),
                        f.offer_id(), f.batch_id(), dayStart(f.from()), dayStart(f.to() == null ? null : f.to().plusDays(1))),
                f.expected(), principal != null ? principal.getName() : "system");
        return new VoucherDtos.VoidResult(n);
    }

    private static java.time.Instant dayStart(java.time.LocalDate d) {
        return d == null ? null : d.atStartOfDay(java.time.ZoneId.of("Africa/Cairo")).toInstant();
    }

    /** Everyone who generated codes, for the history's «اتولد بواسطة» filter. */
    @GetMapping("/codes/creators")
    @PreAuthorize("hasAuthority('PERM_read:vouchers')")
    public List<VoucherDtos.CodeCreator> creators() {
        return service.creators();
    }
}
