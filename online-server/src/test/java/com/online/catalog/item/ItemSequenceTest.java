package com.online.catalog.item;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class ItemSequenceTest {

    private static LectureItem item(String type) {
        LectureItem i = new LectureItem();
        i.setType(type);
        i.setPublishedAt(java.time.Instant.now()); // drafts are covered in ItemPublishTest
        return i;
    }

    @Test
    void everythingAfterAnExamNotTakenWaits() {
        LectureItem v1 = item("video");
        LectureItem e1 = item("exam");
        LectureItem v2 = item("video");
        LectureItem e2 = item("exam");
        LectureItem v3 = item("video");
        List<LectureItem> lecture = List.of(v1, e1, v2, e2, v3);

        // Nothing taken: the first exam itself is open, all after it waits.
        assertThat(ItemSequence.blockedIds(lecture, Set.of()))
                .containsExactlyInAnyOrder(v2.getId(), e2.getId(), v3.getId());
        // First exam taken: up to and including the next exam opens.
        assertThat(ItemSequence.blockedIds(lecture, Set.of(e1.getId())))
                .containsExactly(v3.getId());
        // Both taken: all open.
        assertThat(ItemSequence.blockedIds(lecture, Set.of(e1.getId(), e2.getId()))).isEmpty();
        // Only the later one taken: the first still holds everything after it.
        assertThat(ItemSequence.blockedIds(lecture, Set.of(e2.getId())))
                .containsExactlyInAnyOrder(v2.getId(), e2.getId(), v3.getId());
    }

    @Test
    void videosNeverHold() {
        List<LectureItem> lecture = List.of(item("video"), item("video"), item("video"));
        assertThat(ItemSequence.blockedIds(lecture, Set.of())).isEmpty();
        assertThat(ItemSequence.blockedIds(List.of(), Set.of())).isEmpty();
    }
}
