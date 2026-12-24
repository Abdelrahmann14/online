package com.online.catalog.item;

import com.online.common.exception.BusinessRuleException;
import com.online.exam.repository.QuizAttemptRepository;
import com.online.video.VideoCompletionRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Exams are gates inside a lecture. Videos open in any order, but nothing the
 * admin placed after an exam opens until that exam was taken (an attempt was
 * submitted or ran out of time), pass or fail. Once it was taken, everything
 * up to the next exam opens, again in any order. Videos never hold anything.
 */
@Service
public class ItemSequence {

    /** Attempt statuses that count as "the exam was taken". */
    public static final List<String> TAKEN = List.of("submitted", "expired");

    private final LectureItemRepository items;
    private final VideoCompletionRepository completions;
    private final QuizAttemptRepository attempts;

    public ItemSequence(LectureItemRepository items, VideoCompletionRepository completions,
                        QuizAttemptRepository attempts) {
        this.items = items;
        this.completions = completions;
        this.attempts = attempts;
    }

    public boolean isDone(UUID userId, LectureItem item) {
        return "video".equals(item.getType())
                ? completions.existsByUserIdAndVideoItemId(userId, item.getId())
                : attempts.existsByUserIdAndExamItemIdAndStatusIn(userId, item.getId(), TAKEN);
    }

    /** True when {@code item} is an exam the student hasn't taken yet: it holds everything after it. */
    public boolean holds(UUID userId, LectureItem item) {
        return "exam".equals(item.getType()) && !isDone(userId, item);
    }

    /** The first earlier exam the student hasn't taken, or null when {@code item} is open. */
    @Transactional(readOnly = true)
    public LectureItem blocker(UUID userId, LectureItem item) {
        // Drafts are invisible to students: they never hold anything.
        for (LectureItem i : items.findByLectureIdAndPublishedAtIsNotNullOrderBySortOrderAsc(item.getLectureId())) {
            if (i.getId().equals(item.getId())) return null;
            if (holds(userId, i)) return i;
        }
        return null;
    }

    /**
     * The same rule as {@link #blocker} for a whole lecture at once, without a
     * query per item: the ids among {@code ordered} (the lecture's items in sort
     * order) that wait behind an earlier exam not in {@code takenExamIds}.
     */
    public static Set<UUID> blockedIds(List<LectureItem> ordered, Set<UUID> takenExamIds) {
        Set<UUID> blocked = new HashSet<>();
        boolean open = true;
        for (LectureItem i : ordered) {
            if (!i.isPublished()) continue; // a draft neither waits nor holds
            if (!open) blocked.add(i.getId());
            else if ("exam".equals(i.getType()) && !takenExamIds.contains(i.getId())) open = false;
        }
        return blocked;
    }

    /** 403 with a plain explanation when an earlier exam wasn't taken yet. */
    public void requireOpen(UUID userId, LectureItem item) {
        if (blocker(userId, item) == null) return;
        throw new BusinessRuleException(HttpStatus.FORBIDDEN, "أكمل الامتحان السابق أولًا");
    }
}
