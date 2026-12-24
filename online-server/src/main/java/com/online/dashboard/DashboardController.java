package com.online.dashboard;

import com.online.dashboard.DashboardDtos.Dashboard;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Admin dashboard: activity over the chosen range (?days=7|30|90), to-dos, inventory. */
@RestController
@RequestMapping("/api/admin/dashboard")
public class DashboardController {

    private final DashboardService service;

    public DashboardController(DashboardService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('PERM_read:dashboard')")
    public Dashboard get(@RequestParam(defaultValue = "30") int days) {
        return service.load(days);
    }
}
