import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Button, Card, ErrorState, Field, Loader, PageHeader, Select, TabPanel, Tabs, type Option } from "@/components/ui";
import { ApiError, errorMessage } from "@/lib/api";
import { AnswersGrid, answersFrom, answersPayload, fieldsFrom, type Answers, type FormField } from "@/modules/auth/dynamicFields";
import { listGrades } from "@/modules/admin/api";
import { useAuth } from "@/auth/AuthContext";
import { Avatar, useAvatarUrl } from "@/components/Avatar";
import { Camera, Trash2 } from "@/components/icons";
import { toJpeg } from "@/lib/image";
import { StudentInfo } from "./StudentInfo";
import { changePassword, getProfile, removeAvatar, updateProfile, uploadAvatar, type ProfileBody } from "./api";

export function ProfilePage() {
  const qc = useQueryClient();
  const { updateUser, isAdmin, adopt } = useAuth();
  const [tab, setTab] = useState("info");
  const profileQ = useQuery({ queryKey: ["profile"], queryFn: getProfile });
  const gradesQ = useQuery({ queryKey: ["grades", "active"], queryFn: () => listGrades(true) });

  const gradeOptions: Option[] = useMemo(
    () => (gradesQ.data ?? []).map((g) => ({ value: g.id, label: g.label_ar })),
    [gradesQ.data],
  );

  const [form, setForm] = useState<ProfileBody>({ first_name: "", second_name: "" });
  const [answers, setAnswers] = useState<Answers>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const extraFields: FormField[] = useMemo(
    () => fieldsFrom(profileQ.data?.extra_fields ?? []),
    [profileQ.data],
  );
  useEffect(() => {
    if (profileQ.data) {
      const d = profileQ.data;
      setForm({
        first_name: d.first_name,
        second_name: d.second_name,
        phone: d.phone ?? "",
        gender: d.gender ?? "",
        grade_id: d.grade_id ?? "",
      });
      setAnswers(answersFrom(d.extra_fields));
    }
  }, [profileQ.data]);

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");

  const saveInfo = useMutation({
    mutationFn: () =>
      updateProfile({
        ...form,
        phone: form.phone || null,
        gender: form.gender || null,
        grade_id: form.grade_id || null,
        answers: answersPayload(extraFields, answers),
      }),
    onSuccess: (saved) => {
      toast.success("تم حفظ البيانات");
      // The header shows the signed-in name: keep it in step with the save.
      updateUser({ first_name: saved?.first_name ?? form.first_name, second_name: saved?.second_name ?? form.second_name });
      qc.invalidateQueries({ queryKey: ["profile"] });
      // A new grade means a different course list.
      qc.invalidateQueries({ queryKey: ["catalog"] });
    },
    onError: (e) => {
      if (e instanceof ApiError) setFieldErrors(e.errors);
      toast.error(errorMessage(e, "تعذّر حفظ البيانات"));
    },
  });

  const savePassword = useMutation({
    mutationFn: () => changePassword(current, next),
    onSuccess: (session) => {
      adopt(session);
      toast.success("تم تغيير كلمة المرور");
      setCurrent("");
      setNext("");
      setConfirm("");
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر تغيير كلمة المرور")),
  });

  function set<K extends keyof ProfileBody>(k: K, v: ProfileBody[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  const tooShort = next.length > 0 && next.length < 6;
  const mismatch = confirm.length > 0 && confirm !== next;

  if (profileQ.isError && !profileQ.data) {
    return (
      <div className="flex flex-col gap-24">
        <PageHeader title="الملف الشخصي" />
        <ErrorState message="تعذّر تحميل بياناتك" error={profileQ.error} onRetry={() => profileQ.refetch()} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-24">
      <PageHeader
        title="الملف الشخصي"
      />
      {profileQ.isLoading ? (
        <Loader />
      ) : (
      <>
      <AvatarCard name={[profileQ.data?.first_name, profileQ.data?.second_name].filter(Boolean).join(" ")} />
      <Card>
        <Tabs
          tabs={[
            { id: "info", label: "البيانات" },
            { id: "password", label: "كلمة المرور" },
          ]}
          active={tab}
          onChange={setTab}
        />
        <TabPanel tabs={[{ id: "info" }, { id: "password" }]} active={tab}>

        {tab === "info" && !isAdmin && profileQ.data && (
          // Starts over from what was saved, never on a mere refetch: that would
          // close the code box when the student comes back from WhatsApp.
          <StudentInfo
            key={JSON.stringify([profileQ.data.grade_id, profileQ.data.extra_fields.map((x) => x.value)])}
            me={profileQ.data}
            grades={gradeOptions}
          />
        )}

        {tab === "info" && isAdmin && (
          <div className="mt-20 grid grid-cols-1 gap-16 sm:grid-cols-2">
            <Field label="الاسم الأول" value={form.first_name} onChange={(e) => set("first_name", e.target.value)} />
            <Field label="الاسم الثاني" value={form.second_name} onChange={(e) => set("second_name", e.target.value)} />
            <Field label="الهاتف" dir="ltr" value={form.phone ?? ""} onChange={(e) => set("phone", e.target.value)} />
            <Select
              label="النوع"
              value={form.gender || null}
              onChange={(v) => set("gender", v ?? "")}
              options={[
                { value: "male", label: "ذكر" },
                { value: "female", label: "أنثى" },
              ]}
            />
            <Select label="الصف" value={form.grade_id || null} onChange={(v) => set("grade_id", v ?? "")} options={gradeOptions} />
            {extraFields.length > 0 && (
              <div className="sm:col-span-2">
                <AnswersGrid
                  fields={extraFields}
                  answers={answers}
                  errors={fieldErrors}
                  onChange={(k, v) => {
                    setAnswers((a) => ({ ...a, [k]: v }));
                    setFieldErrors((e) => ({ ...e, [k]: undefined }));
                  }}
                />
              </div>
            )}
            <div className="sm:col-span-2">
              <Button className="w-full sm:w-auto" loading={saveInfo.isPending} onClick={() => saveInfo.mutate()}>
                حفظ
              </Button>
            </div>
          </div>
        )}

        {tab === "password" && (
          <form
            className="mt-20 flex w-full flex-col gap-16 sm:max-w-sm"
            onSubmit={(e) => {
              e.preventDefault();
              savePassword.mutate();
            }}
          >
            <Field
              label="كلمة المرور الحالية"
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
            <div className="flex flex-col gap-6">
              <Field
                label="كلمة المرور الجديدة"
                type="password"
                autoComplete="new-password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                error={tooShort ? "6 أحرف على الأقل" : undefined}
              />
              {!tooShort && <p className="text-caption text-mid-gray">6 أحرف على الأقل.</p>}
            </div>
            <Field
              label="تأكيد كلمة المرور الجديدة"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              error={mismatch ? "كلمتا المرور غير متطابقتين" : undefined}
            />
            <div>
              <Button
                type="submit"
                className="w-full sm:w-auto"
                loading={savePassword.isPending}
                disabled={!current || next.length < 6 || confirm !== next}
              >
                تغيير كلمة المرور
              </Button>
            </div>
          </form>
        )}
        </TabPanel>
      </Card>
      </>
      )}
    </div>
  );
}

/** Profile picture: the ONLY place a member can set or remove it. Any image
 *  the browser can open is cropped to a square JPEG here; the server decodes
 *  and re-encodes it again, so no uploaded file is ever stored as-is. */
function AvatarCard({ name }: { name: string }) {
  const { user, updateUser } = useAuth();
  const src = useAvatarUrl("/profile/avatar", user?.avatar_version);
  const input = useRef<HTMLInputElement>(null);

  const upload = useMutation({
    mutationFn: async (file: File) => uploadAvatar(await toJpeg(file, 512, 512)),
    onSuccess: (r) => {
      updateUser({ avatar_version: r.avatar_version });
      toast.success("تم تحديث صورتك");
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر رفع الصورة")),
  });
  const remove = useMutation({
    mutationFn: removeAvatar,
    onSuccess: () => {
      updateUser({ avatar_version: null });
      toast.success("تم حذف الصورة");
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حذف الصورة")),
  });

  return (
    <Card className="flex flex-col items-center gap-16 text-center sm:flex-row sm:text-start">
      <div className="relative">
        <Avatar src={src} name={name} size={88} className="ring-4 ring-purple-haze" />
        <button
          type="button"
          onClick={() => input.current?.click()}
          aria-label="تغيير الصورة"
          title="تغيير الصورة"
          className="absolute -bottom-[2px] -end-[2px] flex size-[32px] items-center justify-center rounded-pills border-2 border-pure-white bg-aubergine text-white transition hover:bg-plum-shadow"
        >
          <Camera className="size-[16px]" />
        </button>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <p className="text-body font-bold text-strong">{name || "حسابي"}</p>
        <p className="text-caption text-mid-gray">صورة JPG أو PNG أو WEBP، وتظهر مربّعة في حسابك.</p>
      </div>
      <div className="flex w-full flex-wrap justify-center gap-8 sm:w-auto">
        <Button className="flex-1 sm:flex-none" loading={upload.isPending} onClick={() => input.current?.click()}>
          <Camera className="size-[16px]" />
          {user?.avatar_version ? "تغيير الصورة" : "إضافة صورة"}
        </Button>
        {user?.avatar_version != null && (
          <Button variant="outline" className="flex-1 sm:flex-none" loading={remove.isPending} onClick={() => remove.mutate()}>
            <Trash2 className="size-[16px]" />
            حذف
          </Button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return void toast.error("اختر صورة JPG أو PNG أو WEBP");
          if (f.size > 10 * 1024 * 1024) return void toast.error("حجم الصورة أكبر من 10 ميجابايت");
          upload.mutate(f);
        }}
      />
    </Card>
  );
}
