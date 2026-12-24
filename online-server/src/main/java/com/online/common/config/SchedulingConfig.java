package com.online.common.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Enables @Scheduled jobs (e.g. the overdue exam-attempt sweeper). */
@Configuration
@EnableScheduling
public class SchedulingConfig {
}
