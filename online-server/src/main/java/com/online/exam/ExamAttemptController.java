package com.online.exam;

import com.online.exam.dto.ExamDtos.ActiveAttempt;
import com.online.exam.dto.ExamDtos.AnswerRequest;
import com.online.exam.dto.ExamDtos.AttemptResult;
import com.online.exam.dto.ExamDtos.AttemptReview;
import com.online.exam.dto.ExamDtos.AttemptStart;
import com.online.exam.dto.ExamDtos.ExamInfo;
import com.online.exam.dto.ExamDtos.QuizResultRow;
import com.online.exam.dto.ExamDtos.SubmitRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** Student exam-taking. Scoring is server-side only; is_correct is only ever
 *  sent in the review, once the exam's results are visible. */
@RestController
@RequestMapping("/api/student")
public class ExamAttemptController {

    private final ExamAttemptService service;

    public ExamAttemptController(ExamAttemptService service) {
        this.service = service;
    }

    @GetMapping("/exams/{examItemId}")
    public ExamInfo info(@AuthenticationPrincipal String userId, @PathVariable UUID examItemId) {
        return service.info(UUID.fromString(userId), examItemId);
    }

    /** resume=true: only go on with the unfinished attempt, never begin a new one. */
    @PostMapping("/exams/{examItemId}/attempts")
    public AttemptStart start(@AuthenticationPrincipal String userId, @PathVariable UUID examItemId,
                              @RequestParam(defaultValue = "false") boolean resume) {
        return service.start(UUID.fromString(userId), examItemId, resume);
    }

    @GetMapping("/attempts/active")
    public ResponseEntity<ActiveAttempt> active(@AuthenticationPrincipal String userId) {
        ActiveAttempt a = service.active(UUID.fromString(userId));
        return a == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(a);
    }

    @PutMapping("/attempts/{attemptId}/answers/{questionId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void saveAnswer(@AuthenticationPrincipal String userId, @PathVariable UUID attemptId,
                           @PathVariable UUID questionId, @RequestBody AnswerRequest req) {
        service.saveAnswer(UUID.fromString(userId), attemptId, questionId, req == null ? null : req.choice_ids());
    }

    @PostMapping("/attempts/{attemptId}/submit")
    public AttemptResult submit(@AuthenticationPrincipal String userId, @PathVariable UUID attemptId,
                                @RequestBody(required = false) SubmitRequest req) {
        return service.submit(UUID.fromString(userId), attemptId, req == null ? null : req.answers());
    }

    @GetMapping("/attempts/{attemptId}/review")
    public AttemptReview review(@AuthenticationPrincipal String userId, @PathVariable UUID attemptId) {
        return service.review(UUID.fromString(userId), attemptId);
    }

    @GetMapping("/quiz-results")
    public List<QuizResultRow> results(@AuthenticationPrincipal String userId) {
        return service.results(UUID.fromString(userId));
    }
}
