package com.online.exam.repository;

import com.online.exam.entity.QuizAnswer;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface QuizAnswerRepository extends JpaRepository<QuizAnswer, UUID> {
    List<QuizAnswer> findByAttemptId(UUID attemptId);

    @Modifying(flushAutomatically = true)
    @Query("delete from QuizAnswer a where a.attemptId = :attemptId and a.questionId = :questionId")
    int deleteForQuestion(@Param("attemptId") UUID attemptId, @Param("questionId") UUID questionId);
}
