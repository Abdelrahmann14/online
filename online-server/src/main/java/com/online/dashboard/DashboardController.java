package com.online.dashboard;

import com.online.dashboard.DashboardDtos.Dashboard;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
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

    /** Who the students are (names, scores, birthdays) only for those who may open the students' list. */
    @GetMapping
    @PreAuthorize("hasAuthority('PERM_read:dashboard')")
    public Dashboard get(@RequestParam(defaultValue = "30") int days, Authentication caller) {
        boolean people = caller.getAuthorities().stream().anyMatch(a -> "PERM_read:users".equals(a.getAuthority()));
        return service.load(days, people);
    }
}
