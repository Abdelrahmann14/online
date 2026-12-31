package com.online.common.exception;

import com.fasterxml.jackson.core.exc.StreamConstraintsException;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import com.online.auth.RequestSignInException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.validation.FieldError;
import org.springframework.web.ErrorResponse;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.util.DisconnectedClientHelper;

import java.sql.SQLTransientConnectionException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * One place that turns every exception into an RFC-7807 ProblemDetail with an
 * Arabic {@code detail}. Constraint names map to specific messages; DB-unreachable
 * becomes a fast 503; anything unexpected returns a short reference id (logged
 * with the stack) rather than leaking internals.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    /** The database can't be reached right now (also said by the JWT filter). */
    public static final String UNAVAILABLE = "الخدمة غير متاحة مؤقتاً. حاول بعد قليل";

    @ExceptionHandler(ApplicationException.class)
    ProblemDetail handleApp(ApplicationException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(ex.getStatus(), ex.getMessage());
        if (ex instanceof FieldValidationException fe) {
            pd.setProperty("errors", fe.getErrors());
        }
        return pd;
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ProblemDetail handleValidation(MethodArgumentNotValidException ex) {
        String detail = ex.getBindingResult().getFieldErrors().stream()
                .map(this::fieldMessage)
                .distinct()
                .collect(Collectors.joining("، "));
        // Per-field messages (first one per field) so forms can place each
        // message under its own input; `detail` stays the joined summary.
        Map<String, String> errors = new LinkedHashMap<>();
        ex.getBindingResult().getFieldErrors()
                .forEach(fe -> errors.putIfAbsent(fe.getField(), fieldMessage(fe)));
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST,
                detail.isBlank() ? "بيانات غير صالحة" : detail);
        pd.setTitle("خطأ في التحقق");
        if (!errors.isEmpty()) pd.setProperty("errors", errors);
        return pd;
    }

    private static final java.util.regex.Pattern ARABIC = java.util.regex.Pattern.compile("[\\u0600-\\u06FF]");

    /** Our constraints all carry Arabic messages; a framework default (English)
     *  that slips through is replaced so users never see it. */
    private String fieldMessage(FieldError fe) {
        String m = fe.getDefaultMessage();
        return m != null && ARABIC.matcher(m).find() ? m : "قيمة غير صالحة في أحد الحقول";
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ProblemDetail handleUnreadable(HttpMessageNotReadableException ex) {
        // Jackson's read limits (app.limits.max-request-bytes, see RequestLimitsConfig).
        Throwable t = ex;
        for (int depth = 0; t != null && depth < 10; depth++, t = t.getCause()) {
            if (t instanceof StreamConstraintsException) {
                return ProblemDetail.forStatusAndDetail(HttpStatus.PAYLOAD_TOO_LARGE, "حجم الطلب أكبر من المسموح");
            }
        }
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "صيغة الطلب غير صالحة");
    }

    /** e.g. a malformed UUID in the URL: the thing simply doesn't exist. */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ProblemDetail handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, "العنصر المطلوب غير موجود");
    }

    @ExceptionHandler({MissingServletRequestParameterException.class, MissingServletRequestPartException.class})
    ProblemDetail handleMissingParam(Exception ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "بيانات مطلوبة ناقصة في الطلب");
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ProblemDetail handleTooLarge(MaxUploadSizeExceededException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.PAYLOAD_TOO_LARGE, "الملف أكبر من الحجم المسموح");
    }

    /** An upload that broke off or was put together wrong. */
    @ExceptionHandler(MultipartException.class)
    ProblemDetail handleBrokenUpload(MultipartException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "لم يصل الملف كاملاً. حاول رفعه مرة أخرى");
    }

    @ExceptionHandler(NoResourceFoundException.class)
    ProblemDetail handleNoResource(NoResourceFoundException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, "المسار المطلوب غير موجود");
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    ProblemDetail handleMethod(HttpRequestMethodNotSupportedException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.METHOD_NOT_ALLOWED, "هذا الإجراء غير مدعوم");
    }

    @ExceptionHandler(RequestSignInException.class)
    ProblemDetail handleRequestSignIn(RequestSignInException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, ex.getMessage());
    }

    @ExceptionHandler(BadCredentialsException.class)
    ProblemDetail handleBadCredentials(BadCredentialsException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, "بيانات الدخول غير صحيحة");
    }

    @ExceptionHandler(AccessDeniedException.class)
    ProblemDetail handleAccessDenied(AccessDeniedException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN, "ليس لديك صلاحية لهذا الإجراء");
    }

    /** Somebody saved the row first, or two requests waited on each other and the database let one go. */
    @ExceptionHandler(ConcurrencyFailureException.class)
    ProblemDetail handleConcurrentChange(ConcurrencyFailureException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "تم تعديل هذا العنصر من مكان آخر. حدّث الصفحة وحاول من جديد");
    }

    /**
     * Constraint violations get a specific Arabic message. Real conflicts with
     * stored data (duplicates, rows still referenced) stay 409; values the
     * database cannot hold (too long, failing a check, missing) are 422.
     */
    @ExceptionHandler(DataIntegrityViolationException.class)
    ProblemDetail handleIntegrity(DataIntegrityViolationException ex) {
        String cause = ex.getMostSpecificCause().getMessage();
        String detail = "لا يمكن حفظ البيانات لتعارضها مع قيود قاعدة البيانات";
        HttpStatus status = HttpStatus.CONFLICT;
        if (cause != null) {
            String c = cause.toLowerCase();
            if (c.contains("app_user_email_uidx") || c.contains("app_user_email_lower_uidx")) detail = "هذا البريد مسجّل من قبل";
            else if (c.contains("voucher_code_uidx")) detail = "هذا الكود موجود بالفعل";
            else if (c.contains("offer_slug_uidx")) detail = "هذا الرابط (slug) مستخدم من قبل";
            else if (c.contains("enrollment_user_lecture_uidx")) detail = "الطالب مشترك في هذه المحاضرة بالفعل";
            else if (c.contains("role_name_uidx")) detail = "اسم الدور موجود بالفعل";
            else if (c.contains("grade_label")) detail = "يوجد صف بنفس الاسم بالفعل";
            else if (c.contains("still referenced") || (c.contains("foreign key") && c.contains("delete"))) {
                detail = "لا يمكن الحذف لأن هذا العنصر مرتبط ببيانات أخرى. أوقفه أو أخفِه بدلًا من حذفه";
            } else if (c.contains("foreign key")) {
                detail = "أحد العناصر المرتبطة غير موجود أو تم حذفه. حدّث الصفحة وحاول من جديد";
                status = HttpStatus.UNPROCESSABLE_ENTITY;
            } else if (c.contains("duplicate key") || c.contains("unique constraint")) {
                detail = "هذه القيمة مستخدمة من قبل";
            } else if (c.contains("value too long")) {
                detail = "أحد الحقول أطول من المسموح";
                status = HttpStatus.UNPROCESSABLE_ENTITY;
            } else if (c.contains("check constraint")) {
                detail = "قيمة غير مسموح بها في أحد الحقول";
                status = HttpStatus.UNPROCESSABLE_ENTITY;
            } else if (c.contains("not-null") || c.contains("null value")) {
                detail = "بيانات مطلوبة ناقصة";
                status = HttpStatus.UNPROCESSABLE_ENTITY;
            }
        }
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(status, detail);
        if (cause != null && cause.toLowerCase().contains("app_user_email")) {
            pd.setProperty("errors", Map.of("email", detail));
        }
        return pd;
    }

    /** Named by what Spring wraps it in: a handler for the wrapped SQL exception
     *  alone never runs, handleUnexpected below matches the wrapper first. */
    @ExceptionHandler({CannotCreateTransactionException.class, DataAccessResourceFailureException.class,
            SQLTransientConnectionException.class})
    ProblemDetail handleDbDown(Exception ex) {
        log.warn("Database unreachable: {}", ex.getMessage());
        return ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, UNAVAILABLE);
    }

    @ExceptionHandler(Exception.class)
    ProblemDetail handleUnexpected(Exception ex, HttpServletRequest request) {
        // The page was closed or the line dropped in the middle of an answer:
        // nobody to answer, and nothing went wrong here.
        if (DisconnectedClientHelper.isClientDisconnectedException(ex)) return null;
        // Spring's own refusals of a malformed request (wrong content type, a
        // missing header...) are the caller's mistake, not a server error.
        if (ex instanceof ErrorResponse refused && refused.getStatusCode().is4xxClientError()) {
            HttpStatusCode status = refused.getStatusCode();
            return ProblemDetail.forStatusAndDetail(status, "صيغة الطلب غير صالحة");
        }
        String ref = UUID.randomUUID().toString().substring(0, 8);
        log.error("Unhandled error ref={} path={}", ref, request.getRequestURI(), ex);
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR,
                "حدث خطأ غير متوقع. الرقم المرجعي: " + ref);
        pd.setProperty("reference", ref);
        return pd;
    }
}
