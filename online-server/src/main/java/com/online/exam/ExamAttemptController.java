package com.online.exam;

import com.online.exam.dto.ExamDtos.ActiveAttempt;
import com.online.exam.dto.ExamDtos.AnswerRequest;
import com.online.exam.dto.ExamDtos.AttemptResult;
import com.online.exam.dto.ExamDtos.AttemptReview;
import com.online.exam.dto.ExamDtos.AttemptStart;
import com.online.exam.dto.ExamDtos.ExamInfo;
import com.online.exam.dto.ExamDtos.QuizResultRow;
import com.online.exam.dto.ExamDtos.SubmitRequest;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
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

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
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
    public ExamInfo info(@AuthenticationPrincipal String userId, @PathVariable UUID examItemId,
                         HttpServletRequest request) {
        return service.info(UUID.fromString(userId), examItemId, device(request));
    }

    /** resume=true: only go on with the unfinished attempt, never begin a new one. */
    @PostMapping("/exams/{examItemId}/attempts")
    public AttemptStart start(@AuthenticationPrincipal String userId, @PathVariable UUID examItemId,
                              @RequestParam(defaultValue = "false") boolean resume, HttpServletRequest request) {
        return service.start(UUID.fromString(userId), examItemId, resume, device(request));
    }

    @GetMapping("/attempts/active")
    public ResponseEntity<ActiveAttempt> active(@AuthenticationPrincipal String userId) {
        ActiveAttempt a = service.active(UUID.fromString(userId));
        return a == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(a);
    }

    @PutMapping("/attempts/{attemptId}/answers/{questionId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void saveAnswer(@AuthenticationPrincipal String userId, @PathVariable UUID attemptId,
                           @PathVariable UUID questionId, @RequestBody AnswerRequest req,
                           HttpServletRequest request) {
        service.saveAnswer(UUID.fromString(userId), attemptId, questionId, req == null ? null : req.choice_ids(),
                device(request));
    }

    /** Sent by the open exam page every little while: the attempt stays with this device. */
    @PostMapping("/attempts/{attemptId}/here")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void here(@AuthenticationPrincipal String userId, @PathVariable UUID attemptId, HttpServletRequest request) {
        service.stillHere(UUID.fromString(userId), attemptId, device(request));
    }

    @PostMapping("/attempts/{attemptId}/submit")
    public AttemptResult submit(@AuthenticationPrincipal String userId, @PathVariable UUID attemptId,
                                @RequestBody(required = false) SubmitRequest req, HttpServletRequest request) {
        return service.submit(UUID.fromString(userId), attemptId, req == null ? null : req.answers(), device(request));
    }

    @GetMapping("/attempts/{attemptId}/review")
    public AttemptReview review(@AuthenticationPrincipal String userId, @PathVariable UUID attemptId) {
        return service.review(UUID.fromString(userId), attemptId);
    }

    @GetMapping("/quiz-results")
    public List<QuizResultRow> results(@AuthenticationPrincipal String userId) {
        return service.results(UUID.fromString(userId));
    }

    /**
     * The device a request comes from = the sign-in it was sent with. The
     * browser is not asked who it is: it could say anything. Only a hash is
     * kept, never the token.
     */
    static String device(HttpServletRequest request) {
        String token = request.getHeader(HttpHeaders.AUTHORIZATION);
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest((token == null ? "" : token).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e); // every Java has SHA-256
        }
    }
}
