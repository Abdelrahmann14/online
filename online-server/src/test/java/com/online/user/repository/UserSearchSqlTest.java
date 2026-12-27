package com.online.user.repository;

import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Sort;

import static org.assertj.core.api.Assertions.assertThat;

class UserSearchSqlTest {

    @Test
    void orderByIsWhitelistedWithAStableTieBreak() {
        assertThat(UserSearchRepositoryImpl.orderBy(Sort.by(Sort.Direction.DESC, "createdAt")))
                .isEqualTo(" order by u.created_at desc, u.id");
        assertThat(UserSearchRepositoryImpl.orderBy(Sort.by("userNo").and(Sort.by(Sort.Direction.DESC, "email"))))
                .isEqualTo(" order by u.user_no asc, u.email desc, u.id");
        // Unknown or hostile properties never reach the SQL.
        assertThat(UserSearchRepositoryImpl.orderBy(Sort.by("password_hash; drop table app_user")))
                .isEqualTo(" order by u.created_at desc, u.id");
        assertThat(UserSearchRepositoryImpl.orderBy(Sort.unsorted()))
                .isEqualTo(" order by u.created_at desc, u.id");
    }

    @Test
    void aPhoneIsFoundHoweverItWasWritten() {
        assertThat(UserSearchRepositoryImpl.phoneTerm("+20 101 234 5678")).isEqualTo("01012345678");
        assertThat(UserSearchRepositoryImpl.phoneTerm("٠١٠١-٢٣٤")).isEqualTo("0101234");
        assertThat(UserSearchRepositoryImpl.phoneTerm("0101")).isEqualTo("0101");
        assertThat(UserSearchRepositoryImpl.phoneTerm("ahmed25")).isEqualTo("ahmed25");
        assertThat(UserSearchRepositoryImpl.phoneTerm("+")).isEqualTo("+");
    }

    @Test
    void searchTextIsMatchedLiterally() {
        assertThat(UserSearchRepositoryImpl.escapeLike("50%_off\\")).isEqualTo("50\\%\\_off\\\\");
        assertThat(UserSearchRepositoryImpl.escapeLike("محمد")).isEqualTo("محمد");
    }
}
