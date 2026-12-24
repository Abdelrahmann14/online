package com.online.exam.repository;

import com.online.exam.entity.Choice;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ChoiceRepository extends JpaRepository<Choice, UUID> {

    List<Choice> findByQuestionIdOrderBySortOrderAsc(UUID questionId);

    List<Choice> findByQuestionIdInOrderBySortOrderAsc(List<UUID> questionIds);
}
