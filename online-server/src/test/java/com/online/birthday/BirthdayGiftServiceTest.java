package com.online.birthday;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class BirthdayGiftServiceTest {

    private static final LocalDate BIRTH = LocalDate.of(2010, 10, 20);
    /** The 2026 season's birthday (season = Aug 2026 to May 2027). */
    private static final LocalDate BIRTHDAY = LocalDate.of(2026, 10, 20);
    private static final LocalDate JOINED = LocalDate.of(2025, 1, 1);

    private static BirthdayGiftService.Student student(LocalDate joined, LocalDate birthDateSet) {
        return new BirthdayGiftService.Student(UUID.randomUUID(), "سارة", "female", "الصف الأول",
                joined, BIRTH, birthDateSet);
    }

    @Test
    void aBirthDateThatStoodThirtyDaysBeforeTheBirthdayCounts() {
        assertThat(BirthdayGiftService.due(student(JOINED, JOINED), 2026, BIRTHDAY)).contains(BIRTHDAY);
        assertThat(BirthdayGiftService.due(student(JOINED, BIRTHDAY.minusDays(30)), 2026, BIRTHDAY.plusDays(5)))
                .contains(BIRTHDAY);
    }

    @Test
    void aBirthDateSetOrChangedJustBeforeTheBirthdayEarnsNothingThatSeason() {
        assertThat(BirthdayGiftService.due(student(JOINED, BIRTHDAY.minusDays(29)), 2026, BIRTHDAY)).isEmpty();
        // Moved onto today.
        assertThat(BirthdayGiftService.due(student(JOINED, BIRTHDAY), 2026, BIRTHDAY)).isEmpty();
        // Moved onto a day just gone, then the 30 days waited out: still nothing.
        assertThat(BirthdayGiftService.due(student(JOINED, BIRTHDAY.plusDays(3)), 2026, BIRTHDAY.plusDays(40)))
                .isEmpty();
        // A fresh account (answer written at signup) a few days before its birthday.
        LocalDate signup = BIRTHDAY.minusDays(5);
        assertThat(BirthdayGiftService.due(student(signup, signup), 2026, BIRTHDAY)).isEmpty();
    }

    @Test
    void bornOnLeapDayIsGiftedOnTheLastDayOfFebruary() {
        LocalDate leapDay = LocalDate.of(2012, 2, 29);
        assertThat(BirthdayGiftService.birthdayIn(2026, leapDay)).contains(LocalDate.of(2027, 2, 28));
        assertThat(BirthdayGiftService.birthdayIn(2027, leapDay)).contains(LocalDate.of(2028, 2, 29));
    }

    @Test
    void theSeasonRunsFromAugustToMay() {
        assertThat(BirthdayGiftService.seasonOf(LocalDate.of(2026, 8, 1))).contains(2026);
        assertThat(BirthdayGiftService.seasonOf(LocalDate.of(2027, 5, 31))).contains(2026);
        assertThat(BirthdayGiftService.seasonOf(LocalDate.of(2027, 6, 1))).isEmpty();
        assertThat(BirthdayGiftService.birthdayIn(2026, LocalDate.of(2010, 7, 15))).isEmpty();
    }

    @Test
    void notBeforeTheBirthday() {
        assertThat(BirthdayGiftService.due(student(JOINED, JOINED), 2026, BIRTHDAY.minusDays(1))).isEmpty();
    }
}
