package com.online.signupform;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.FieldValidationException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.util.PhoneNumbers;
import com.online.signupform.SignupFieldDtos.Answer;
import com.online.signupform.SignupFieldDtos.ExtraField;
import com.online.signupform.SignupFieldDtos.FieldAdmin;
import com.online.signupform.SignupFieldDtos.FieldBody;
import com.online.signupform.SignupFieldDtos.FieldView;
import com.online.user.entity.AppUser;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The teacher-configurable part of the signup form: managing fields (admin)
 * and validating + storing a new student's answers (public signup).
 */
@Service
public class SignupFormService {

    /** Seeded fields the rules know by key (V6): the parent's number must be
     *  another number, and the school is the one answer a student may change. */
    public static final String PARENT_PHONE = "parent_phone";
    public static final String SCHOOL = "school";

    static final int MAX_CUSTOM_FIELDS = 30;
    static final int MAX_OPTIONS = 30;
    static final Set<String> CHOICE_TYPES = Set.of("select", "radio", "multiselect");
    static final Set<String> BOUNDED_TYPES = Set.of("text", "textarea", "number");
    private static final String EMAIL = "^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$";

    private final SignupFieldRepository fields;
    private final UserFieldValueRepository values;
    private final ObjectMapper json;

    public SignupFormService(SignupFieldRepository fields, UserFieldValueRepository values, ObjectMapper json) {
        this.fields = fields;
        this.values = values;
        this.json = json;
    }

    // ── public form ─────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<FieldView> publicFields() {
        return fields.findByEnabledTrueOrderBySortOrderAscCreatedAtAsc().stream().map(this::view).toList();
    }

    /** Normalised answers ready to store, or a FieldValidationException listing every problem. */
    public record Answers(Map<SignupField, String> values) {}

    /**
     * Validates every ENABLED field against what was sent. Disabled fields and
     * unknown keys are ignored. {@code preErrors} (core-field problems found by
     * the caller) are merged so the student sees everything in one round trip.
     */
    @Transactional(readOnly = true)
    public Answers validate(Map<String, Object> answers, String studentPhone, Map<String, String> preErrors) {
        Map<String, String> errors = new LinkedHashMap<>(preErrors);
        Map<SignupField, String> out = new LinkedHashMap<>();
        for (SignupField f : fields.findByEnabledTrueOrderBySortOrderAscCreatedAtAsc()) {
            Object raw = answers.get(f.getFieldKey());
            try {
                String v = normalise(f, raw, null);
                if (v == null) {
                    if (f.isRequired()) {
                        throw new Invalid("checkbox".equals(f.getType())
                                ? "يجب الموافقة على «" + f.getLabel() + "»"
                                : f.getLabel() + " مطلوب");
                    }
                    continue;
                }
                if (PARENT_PHONE.equals(f.getFieldKey()) && v.equals(studentPhone)) {
                    throw new Invalid("رقم ولي الأمر يجب أن يختلف عن رقمك");
                }
                out.put(f, v);
            } catch (Invalid e) {
                errors.put(f.getFieldKey(), e.getMessage());
            }
        }
        if (!errors.isEmpty()) throw new FieldValidationException(HttpStatus.BAD_REQUEST, errors);
        return new Answers(out);
    }

    /** Checked answers in the shape the form sends them, {key: value}: what may be kept and checked again. */
    public Map<String, Object> asSent(Answers answers) {
        Map<String, Object> out = new LinkedHashMap<>();
        answers.values().forEach((f, v) -> out.put(f.getFieldKey(), raw(f, v)));
        return out;
    }

    /** Writes a new student's answers into user_field_value. */
    @Transactional
    public void store(AppUser user, Answers answers) {
        List<UserFieldValue> rows = new ArrayList<>();
        answers.values().forEach((f, v) -> {
            UserFieldValue row = new UserFieldValue();
            row.setUserId(user.getId());
            row.setFieldId(f.getId());
            row.setValue(v);
            rows.add(row);
        });
        values.saveAll(rows);
    }

    /**
     * A member's signup fields in form order: every field currently shown on
     * the form (so an empty one can still be filled in) plus hidden ones that
     * already hold an answer (so nothing collected disappears).
     */
    @Transactional(readOnly = true)
    public List<ExtraField> extraFields(UUID userId) {
        Map<UUID, String> byField = values.findByUserId(userId).stream()
                .collect(Collectors.toMap(UserFieldValue::getFieldId, UserFieldValue::getValue));
        return fields.findAllByOrderBySortOrderAscCreatedAtAsc().stream()
                .filter(f -> f.isEnabled() || byField.containsKey(f.getId()))
                .map(f -> {
                    String stored = byField.get(f.getId());
                    return new ExtraField(view(f), raw(f, stored), stored == null ? null : display(f, stored));
                })
                .toList();
    }

    /** The member's parent's mobile, or null. */
    @Transactional(readOnly = true)
    public String parentPhone(UUID userId) {
        return values.findByUserId(userId).stream()
                .filter(v -> fields.findById(v.getFieldId()).filter(f -> PARENT_PHONE.equals(f.getFieldKey())).isPresent())
                .map(UserFieldValue::getValue).findFirst().orElse(null);
    }

    /** Several members' answers as readable lines, in form order. */
    @Transactional(readOnly = true)
    public Map<UUID, List<Answer>> answersOf(Collection<UUID> userIds) {
        if (userIds.isEmpty()) return Map.of();
        Map<UUID, Map<UUID, String>> byUser = values.findByUserIdIn(userIds).stream().collect(Collectors.groupingBy(
                UserFieldValue::getUserId, Collectors.toMap(UserFieldValue::getFieldId, UserFieldValue::getValue)));
        List<SignupField> order = fields.findAllByOrderBySortOrderAscCreatedAtAsc();
        Map<UUID, List<Answer>> out = new HashMap<>();
        byUser.forEach((user, answers) -> out.put(user, order.stream()
                .filter(f -> answers.containsKey(f.getId()))
                .map(f -> new Answer(f.getLabel(), display(f, answers.get(f.getId()))))
                .toList()));
        return out;
    }

    /**
     * Edits an existing member's answers (admin or the student themselves).
     * Only keys present in {@code answers} change; an empty value clears the
     * existing answer unless the field is shown and required. Same format rules
     * as signup, for what is new: an answer sent back as it was stays, even if
     * staff have since changed the field's choices or limits. Otherwise nothing
     * else about that member could be saved.
     */
    @Transactional
    public void updateAnswers(AppUser user, Map<String, Object> answers) {
        if (answers == null || answers.isEmpty()) return;
        Map<String, SignupField> byKey = fields.findAll().stream()
                .collect(Collectors.toMap(SignupField::getFieldKey, Function.identity()));
        Map<UUID, UserFieldValue> stored = values.findByUserId(user.getId()).stream()
                .collect(Collectors.toMap(UserFieldValue::getFieldId, Function.identity()));
        Map<String, String> errors = new LinkedHashMap<>();
        Map<SignupField, String> set = new LinkedHashMap<>();
        List<UserFieldValue> clear = new ArrayList<>();
        answers.forEach((key, raw) -> {
            SignupField f = byKey.get(key);
            if (f == null) return;
            UserFieldValue row = stored.get(f.getId());
            boolean answered = row != null;
            String old = answered ? row.getValue() : null;
            try {
                String v = answered && raw(f, old).equals(raw) ? old : normalise(f, raw, old);
                if (v == null) {
                    // A required field added after this member signed up stays
                    // empty without blocking other edits; only wiping an
                    // existing answer is refused.
                    if (answered && f.isEnabled() && f.isRequired()) {
                        throw new Invalid("checkbox".equals(f.getType())
                                ? "يجب الموافقة على «" + f.getLabel() + "»"
                                : f.getLabel() + " مطلوب");
                    }
                    if (answered) clear.add(row);
                    return;
                }
                if (PARENT_PHONE.equals(f.getFieldKey()) && v.equals(user.getPhone())) {
                    throw new Invalid("رقم ولي الأمر يجب أن يختلف عن رقم الطالب");
                }
                set.put(f, v);
            } catch (Invalid e) {
                errors.put(key, e.getMessage());
            }
        });
        if (!errors.isEmpty()) throw new FieldValidationException(HttpStatus.BAD_REQUEST, errors);
        values.deleteAll(clear);
        set.forEach((f, v) -> {
            UserFieldValue row = stored.computeIfAbsent(f.getId(), id -> {
                UserFieldValue r = new UserFieldValue();
                r.setUserId(user.getId());
                r.setFieldId(id);
                return r;
            });
            // updated_at = when the ANSWER changed, not every profile save.
            if (v.equals(row.getValue())) return;
            row.setValue(v);
            row.setUpdatedAt(Instant.now());
            values.save(row);
        });
    }

    // ── admin ───────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<FieldAdmin> list() {
        Map<UUID, Long> counts = new HashMap<>();
        for (Object[] r : values.countByField()) counts.put((UUID) r[0], (Long) r[1]);
        return fields.findAllByOrderBySortOrderAscCreatedAtAsc().stream()
                .map(f -> admin(f, counts.getOrDefault(f.getId(), 0L)))
                .toList();
    }

    @Transactional
    public FieldAdmin create(FieldBody body) {
        if (fields.count() >= MAX_CUSTOM_FIELDS) {
            throw new BusinessRuleException("وصلت للحد الأقصى (" + MAX_CUSTOM_FIELDS + " حقلاً)");
        }
        SignupField f = new SignupField();
        f.setFieldKey("f_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10));
        f.setType(body.type());
        apply(f, body);
        f.setSortOrder(fields.maxSortOrder() + 1);
        return admin(fields.save(f), 0);
    }

    @Transactional
    public FieldAdmin update(UUID id, FieldBody body) {
        SignupField f = load(id);
        long answered = values.countByFieldId(id);
        if (!f.getType().equals(body.type())) {
            // Stored answers are shaped by the type (a list for multiselect,
            // "true" for a checkbox...), so the type is locked once answered.
            if (answered > 0) {
                throw new FieldValidationException(HttpStatus.CONFLICT, "type",
                        "لا يمكن تغيير نوع حقل أجاب عليه طلاب. أضف حقلاً جديداً بالنوع المطلوب");
            }
            f.setType(body.type());
        }
        apply(f, body);
        return admin(fields.save(f), answered);
    }

    /**
     * Deletes a field nobody answered. Once even one student answered it, it
     * can only be disabled (hidden from the signup form, answers kept and still
     * shown / editable on the member's profile): 409.
     */
    @Transactional
    public void delete(UUID id) {
        SignupField f = load(id);
        if (values.countByFieldId(id) > 0) {
            throw new BusinessRuleException(HttpStatus.CONFLICT,
                    "لا يمكن حذف حقل أجاب عليه طلاب. عطّله بدلًا من حذفه، وستبقى إجاباتهم محفوظة");
        }
        fields.delete(f);
    }

    /** Shows / hides the field on the signup form; answers are always kept. */
    @Transactional
    public FieldAdmin setEnabled(UUID id, boolean enabled) {
        SignupField f = load(id);
        f.setEnabled(enabled);
        return admin(fields.save(f), values.countByFieldId(id));
    }

    @Transactional
    public List<FieldAdmin> reorder(List<UUID> ids) {
        Map<UUID, SignupField> all = fields.findAll().stream()
                .collect(Collectors.toMap(SignupField::getId, Function.identity()));
        if (ids.size() != all.size() || !all.keySet().equals(new HashSet<>(ids))) {
            throw new BusinessRuleException("قائمة الترتيب لا تطابق الحقول الحالية. حدّث الصفحة وحاول من جديد");
        }
        for (int i = 0; i < ids.size(); i++) all.get(ids.get(i)).setSortOrder(i + 1);
        fields.saveAll(all.values());
        return list();
    }

    // ── helpers ─────────────────────────────────────────────────────────────

    private SignupField load(UUID id) {
        return fields.findById(id).orElseThrow(() -> new ResourceNotFoundException("الحقل غير موجود"));
    }

    /** Validates the teacher's configuration and copies it onto the entity. */
    private void apply(SignupField f, FieldBody b) {
        String type = f.getType();
        Map<String, String> errors = new LinkedHashMap<>();

        List<String> options = null;
        if (CHOICE_TYPES.contains(type)) {
            LinkedHashSet<String> clean = new LinkedHashSet<>();
            if (b.options() != null) {
                for (String o : b.options()) {
                    String t = o == null ? "" : o.trim().replaceAll("\\s+", " ");
                    if (t.isEmpty()) continue;
                    if (t.length() > 100) errors.put("options", "كل اختيار 100 حرف كحد أقصى");
                    clean.add(t);
                }
            }
            if (clean.size() < 2) errors.putIfAbsent("options", "أضف اختيارين على الأقل");
            if (clean.size() > MAX_OPTIONS) errors.putIfAbsent("options", "الحد الأقصى " + MAX_OPTIONS + " اختياراً");
            options = new ArrayList<>(clean);
        }

        Integer min = null, max = null;
        if (BOUNDED_TYPES.contains(type)) {
            min = b.min_value();
            max = b.max_value();
            boolean isText = !"number".equals(type);
            int cap = "textarea".equals(type) ? 2000 : 190;
            if (isText && min != null && min < 0) errors.put("min_value", "أقل عدد حروف لا يكون سالباً");
            if (isText && max != null && (max < 1 || max > cap)) {
                errors.put("max_value", "أقصى عدد حروف بين 1 و" + cap);
            }
            if (min != null && max != null && min > max) errors.put("max_value", "الحد الأقصى يجب أن يكون أكبر من أو يساوي الحد الأدنى");
            // Without an explicit maximum, answers are capped at the default
            // (190 / 1000 characters): a higher minimum would refuse every answer.
            if (isText && min != null && (max == null || max >= min) && min > effectiveMax(type, max)) {
                errors.put("min_value", "الحد الأدنى أكبر من الحد الأقصى (" + effectiveMax(type, max) + " حرفاً)");
            }
        }
        if (!errors.isEmpty()) throw new FieldValidationException(HttpStatus.BAD_REQUEST, errors);

        f.setLabel(b.label().trim().replaceAll("\\s+", " "));
        f.setPlaceholder(blankToNull(b.placeholder()));
        f.setHelpText(blankToNull(b.help_text()));
        f.setOptions(options == null ? null : write(options));
        f.setMinValue(min);
        f.setMaxValue(max);
        f.setRequired(Boolean.TRUE.equals(b.required()));
        f.setEnabled(Boolean.TRUE.equals(b.enabled()));
    }

    /** The longest answer a text / textarea field accepts (explicit max, else the default). */
    static int effectiveMax(String type, Integer max) {
        return max != null ? max : ("textarea".equals(type) ? 1000 : 190);
    }

    /** null = empty answer. Throws Invalid with an Arabic message on a bad value.
     *  {@code old}: the stored answer; its choices stay allowed when staff took them off the list. */
    private String normalise(SignupField f, Object raw, String old) {
        String label = f.getLabel();
        switch (f.getType()) {
            case "checkbox" -> {
                boolean on = Boolean.TRUE.equals(raw) || "true".equals(String.valueOf(raw));
                return on ? "true" : null;
            }
            case "multiselect" -> {
                if (raw == null) return null;
                if (!(raw instanceof Collection<?> list)) throw new Invalid("قيمة غير صالحة في «" + label + "»");
                Set<String> opts = new HashSet<>(options(f));
                if (old != null) opts.addAll(read(old));
                LinkedHashSet<String> picked = new LinkedHashSet<>();
                for (Object o : list) {
                    String s = String.valueOf(o);
                    if (!opts.contains(s)) throw new Invalid("اختيار غير موجود في «" + label + "»");
                    picked.add(s);
                }
                return picked.isEmpty() ? null : write(new ArrayList<>(picked));
            }
            default -> { /* single string value below */ }
        }

        if (raw != null && !(raw instanceof String) && !(raw instanceof Number)) {
            throw new Invalid("قيمة غير صالحة في «" + label + "»");
        }
        // The database holds no NUL character.
        String s = raw == null ? null : String.valueOf(raw).replace("\u0000", "").trim();
        if (s == null || s.isEmpty()) return null;

        switch (f.getType()) {
            case "phone" -> {
                String p = PhoneNumbers.normalize(s);
                if (!PhoneNumbers.isMobile(p)) throw new Invalid(label + ": رقم غير صحيح (11 رقماً يبدأ بـ 01)");
                return p;
            }
            case "email" -> {
                String e = s.toLowerCase();
                if (e.length() > 190 || !e.matches(EMAIL)) throw new Invalid(label + ": بريد إلكتروني غير صالح");
                return e;
            }
            case "number" -> {
                BigDecimal n = parseNumber(s);
                if (n == null) throw new Invalid(label + ": اكتب رقماً صحيحاً");
                if (f.getMinValue() != null && n.compareTo(BigDecimal.valueOf(f.getMinValue())) < 0) {
                    throw new Invalid(label + ": أقل قيمة " + f.getMinValue());
                }
                if (f.getMaxValue() != null && n.compareTo(BigDecimal.valueOf(f.getMaxValue())) > 0) {
                    throw new Invalid(label + ": أكبر قيمة " + f.getMaxValue());
                }
                return n.stripTrailingZeros().toPlainString();
            }
            case "date" -> {
                try {
                    LocalDate d = LocalDate.parse(PhoneNumbers.asciiDigits(s));
                    if (d.getYear() < 1900 || d.getYear() > 2100) throw new Invalid(label + ": تاريخ غير منطقي");
                    return d.toString();
                } catch (DateTimeParseException ex) {
                    throw new Invalid(label + ": تاريخ غير صالح");
                }
            }
            case "select", "radio" -> {
                if (!options(f).contains(s)) throw new Invalid("اختيار غير موجود في «" + label + "»");
                return s;
            }
            default -> { // text, textarea
                String t = "textarea".equals(f.getType()) ? s : s.replaceAll("\\s+", " ");
                int max = effectiveMax(f.getType(), f.getMaxValue());
                if (f.getMinValue() != null && t.length() < f.getMinValue()) {
                    throw new Invalid(label + ": " + f.getMinValue() + " حروف على الأقل");
                }
                if (t.length() > max) throw new Invalid(label + ": " + max + " حرفاً كحد أقصى");
                return t;
            }
        }
    }

    static final int MAX_NUMBER_CHARS = 30;
    static final int MAX_NUMBER_SCALE = 20;
    static final int MAX_NUMBER_PRECISION = 30;

    /**
     * A number answer as typed (Arabic-Indic digits and the Arabic decimal sign
     * allowed), or null when it is not a sensible number. The size limits come
     * first: "1e999999999" is a valid BigDecimal whose plain form is a billion
     * characters, so it must never reach toPlainString().
     */
    static BigDecimal parseNumber(String s) {
        if (s == null || s.length() > MAX_NUMBER_CHARS) return null;
        BigDecimal n;
        try {
            n = new BigDecimal(PhoneNumbers.asciiDigits(s).replace('٫', '.'));
        } catch (NumberFormatException ex) {
            return null;
        }
        if (Math.abs(n.scale()) > MAX_NUMBER_SCALE || n.precision() > MAX_NUMBER_PRECISION) return null;
        return n;
    }

    /** Stored text back to the shape the inputs use. */
    private Object raw(SignupField f, String stored) {
        if (stored == null) return null;
        if ("checkbox".equals(f.getType())) return "true".equals(stored);
        if ("multiselect".equals(f.getType())) return read(stored);
        return stored;
    }

    private String display(SignupField f, String stored) {
        if ("checkbox".equals(f.getType())) return "نعم";
        if ("multiselect".equals(f.getType())) return String.join("، ", read(stored));
        return stored;
    }

    private List<String> options(SignupField f) {
        return f.getOptions() == null ? List.of() : read(f.getOptions());
    }

    private FieldView view(SignupField f) {
        return new FieldView(f.getId(), f.getFieldKey(), f.getLabel(), f.getType(), f.getPlaceholder(),
                f.getHelpText(), options(f), f.getMinValue(), f.getMaxValue(), f.isRequired());
    }

    private FieldAdmin admin(SignupField f, long answerCount) {
        return new FieldAdmin(f.getId(), f.getFieldKey(), f.getLabel(), f.getType(), f.getPlaceholder(),
                f.getHelpText(), options(f), f.getMinValue(), f.getMaxValue(), f.isRequired(), f.isEnabled(),
                f.getSortOrder(), Math.max(answerCount, 0));
    }

    private String write(List<String> list) {
        try {
            return json.writeValueAsString(list);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private List<String> read(String s) {
        try {
            return json.readValue(s, new TypeReference<List<String>>() {});
        } catch (JsonProcessingException e) {
            return List.of();
        }
    }

    private static String blankToNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    /** Internal: one field's validation failure. */
    private static final class Invalid extends RuntimeException {
        Invalid(String message) {
            super(message, null, false, false);
        }
    }
}
