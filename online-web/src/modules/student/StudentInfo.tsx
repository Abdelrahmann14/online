import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import type { CodeSent } from "@/auth/types";
import { Badge, Button, FieldError, Modal, Select, type Option } from "@/components/ui";
import { ApiError, errorMessage } from "@/lib/api";
import type { UserDetail } from "@/modules/admin/types";
import { CodeStep } from "@/modules/auth/CodeStep";
import { PasswordInput } from "@/modules/auth/AuthShell";
import { DynamicField, fieldsFrom, PhoneBoxes, validateField } from "@/modules/auth/dynamicFields";
import { changePhone, confirmPhone, resendPhoneCode, updateStudentProfile } from "./api";

/** The one signup answer a student may change themselves (the server allows no other). */
const SCHOOL = "school";

/**
 * A student's own data: grade and school are edited in place, the mobile in
 * its own steps, and the rest is read only (staff change it).
 */
export function StudentInfo({ me, grades }: { me: UserDetail; grades: Option[] }) {
  const qc = useQueryClient();
  // Staff may have made the field another kind of question: only one with a single written answer is edited here.
  const school = me.extra_fields.find(
    (x) => x.field.key === SCHOOL && x.field.type !== "multiselect" && x.field.type !== "checkbox",
  );
  const schoolField = school && fieldsFrom([school])[0];
  const savedSchool = typeof school?.value === "string" ? school.value : "";
  const [grade, setGrade] = useState(me.grade_id ?? "");
  const [schoolName, setSchoolName] = useState(savedSchool);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [changing, setChanging] = useState(false);

  const save = useMutation({
    mutationFn: () => updateStudentProfile({ grade_id: grade, ...(schoolName !== savedSchool ? { school: schoolName } : {}) }),
    onSuccess: () => {
      toast.success("تم حفظ البيانات");
      qc.invalidateQueries({ queryKey: ["profile"] });
      // A new grade means a different course list.
      qc.invalidateQueries({ queryKey: ["catalog"] });
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(e.errors);
      toast.error(errorMessage(e, "تعذّر حفظ البيانات"));
    },
  });

  function submit() {
    const bad = schoolField && schoolName !== savedSchool ? validateField(schoolField, schoolName) : undefined;
    if (bad) return setErrors({ [SCHOOL]: bad });
    save.mutate();
  }
  const changed = grade !== (me.grade_id ?? "") || schoolName !== savedSchool;

  // The current grade stays listed even when it is no longer offered to new students.
  const options =
    me.grade_id && me.grade_label && !grades.some((g) => g.value === me.grade_id)
      ? [{ value: me.grade_id, label: me.grade_label }, ...grades]
      : grades;

  const fixed: { label: string; value: string | null; ltr?: boolean }[] = [
    { label: "الاسم", value: `${me.first_name} ${me.second_name}` },
    { label: "البريد الإلكتروني", value: me.email, ltr: true },
    { label: "النوع", value: me.gender === "male" ? "طالب" : me.gender === "female" ? "طالبة" : null },
    ...me.extra_fields
      .filter((x) => x !== school)
      .map((x) => ({ label: x.field.label, value: x.display, ltr: ["phone", "date", "number"].includes(x.field.type) })),
  ].filter((x) => x.value);

  return (
    <div className="mt-20 flex flex-col gap-24">
      <div className="flex flex-wrap items-center justify-between gap-12 rounded-buttons border border-fog px-16 py-12">
        <div className="flex flex-col gap-[2px]">
          <span className="text-caption text-mid-gray">رقم الموبايل</span>
          <span className="flex flex-wrap items-center gap-10">
            <span dir="ltr" className="font-numeric text-body font-bold text-strong">
              {me.phone ?? "لا يوجد"}
            </span>
            {me.phone_verified && <Badge tone="success">مؤكّد</Badge>}
          </span>
        </div>
        <Button variant="outline" onClick={() => setChanging(true)}>
          تغيير الرقم
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-16 sm:grid-cols-2">
        <div className="flex flex-col gap-6">
          <Select
            label="الصف"
            value={grade || null}
            onChange={(v) => {
              setGrade(v ?? "");
              setErrors({});
            }}
            options={options}
          />
          {errors.grade_id && <FieldError message={errors.grade_id} />}
        </div>
        {schoolField && (
          <DynamicField
            field={schoolField}
            value={schoolName}
            onChange={(v) => {
              setSchoolName(String(v));
              setErrors({});
            }}
            error={errors[SCHOOL]}
          />
        )}
        <div className="sm:col-span-2">
          <Button className="w-full sm:w-auto" loading={save.isPending} disabled={!changed || !grade} onClick={submit}>
            حفظ
          </Button>
        </div>
      </div>

      <section className="flex flex-col gap-16 border-t border-fog pt-20">
        <p className="text-body-sm text-mid-gray">لتغيير أي من هذه البيانات، تواصل مع فريق المنصة.</p>
        <dl className="grid grid-cols-1 gap-x-24 gap-y-16 sm:grid-cols-2">
          {fixed.map((x, i) => (
            <div key={i} className="flex min-w-0 flex-col gap-[2px]">
              <dt className="text-caption text-mid-gray">{x.label}</dt>
              <dd className="break-words text-body-sm font-semibold text-strong">
                {x.ltr ? (
                  <bdi dir="ltr" className="font-numeric">
                    {x.value}
                  </bdi>
                ) : (
                  x.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {changing && (
        <PhoneModal
          onClose={() => setChanging(false)}
          onChanged={() => {
            setChanging(false);
            toast.success("تم تغيير رقمك");
            qc.invalidateQueries({ queryKey: ["profile"] });
          }}
        />
      )}
    </div>
  );
}

/** New number, then (when staff ask for confirmed numbers) the code sent to it. */
function PhoneModal({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [passwordError, setPasswordError] = useState<string>();
  const [code, setCode] = useState<CodeSent | null>(null);

  const start = useMutation({
    mutationFn: () => changePhone(phone, password),
    onSuccess: (r) => (r.code ? setCode(r.code) : onChanged()),
    onError: (e) => {
      const said = e instanceof ApiError ? e.errors : {};
      if (said.current_password) setPasswordError(said.current_password);
      else setError(said.phone || errorMessage(e, "تعذّر تغيير الرقم. حاول مرة أخرى"));
    },
  });
  const submit = () => {
    if (start.isPending) return; // Enter again while the first is on its way: one code, not two
    if (!/^01[0125]\d{8}$/.test(phone)) return setError("اكتب رقمًا صحيحًا من 11 رقمًا يبدأ بـ 010 أو 011 أو 012 أو 015");
    if (!password) return setPasswordError("كلمة المرور الحالية مطلوبة");
    start.mutate();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="تغيير رقم الموبايل"
      footer={
        code ? undefined : (
          <>
            <Button loading={start.isPending} onClick={submit}>
              متابعة
            </Button>
            <Button variant="ghost" onClick={onClose} disabled={start.isPending}>
              إلغاء
            </Button>
          </>
        )
      }
    >
      {code ? (
        <CodeStep
          key={code.id}
          sent={code}
          onConfirm={async (typed) => {
            await confirmPhone(code.id, typed);
            onChanged();
          }}
          onResend={() => resendPhoneCode(code.id)}
          onEdit={() => setCode(null)}
        />
      ) : (
        <form
          className="flex flex-col gap-16"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <PhoneBoxes
            id="new-phone"
            label="الرقم الجديد"
            autoComplete="tel-national"
            autoFocus
            value={phone}
            onChange={(v) => {
              setPhone(v);
              setError(undefined);
            }}
            error={error}
          />
          {/* The number gets a forgotten password back: a device left signed in must not be enough to move it. */}
          <PasswordInput
            id="new-phone-password"
            label="كلمة المرور الحالية"
            autoComplete="current-password"
            value={password}
            onChange={(v) => {
              setPassword(v);
              setPasswordError(undefined);
            }}
            error={passwordError}
          />
          {/* Two fields: without a submit button of its own, Enter would do nothing. */}
          <button type="submit" hidden />
        </form>
      )}
    </Modal>
  );
}
