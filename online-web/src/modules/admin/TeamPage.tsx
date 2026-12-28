import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  FieldError,
  FloatField,
  IconButton,
  Loader,
  Modal,
  PageHeader,
  Switch,
} from "@/components/ui";
import { ArrowDown, ArrowUp, Eye, EyeOff, ImagePlus, Pencil, Plus, Trash2, UsersRound } from "@/components/icons";
import { useAuth } from "@/auth/AuthContext";
import { AuthedImage } from "@/components/AuthedImage";
import { ApiError, errorMessage } from "@/lib/api";
import { TEAM_ARCH } from "@/modules/public/landing/teamApi";
import {
  createTeamMember,
  deleteTeamMember,
  listTeam,
  reorderTeam,
  setTeamMemberActive,
  updateTeamMember,
  uploadTeamPhoto,
  type TeamBody,
} from "./api";
import { framedJpeg, framePicture, PhotoFramer, TEAM_PHOTO, type Framed } from "./PhotoFramer";
import type { TeamMemberAdmin } from "./types";

const KEY = ["team-admin"];

/** The teacher's team, as introduced on the landing page. */
export function TeamPage() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission("create:team");
  const canUpdate = hasPermission("update:team");
  const canDelete = hasPermission("delete:team");

  const q = useQuery({ queryKey: KEY, queryFn: listTeam });
  const team = q.data ?? [];
  const [editing, setEditing] = useState<TeamMemberAdmin | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<TeamMemberAdmin | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: KEY });
    qc.invalidateQueries({ queryKey: ["public-team"] });
  };

  const toggle = useMutation({
    mutationFn: (m: TeamMemberAdmin) => setTeamMemberActive(m.id, !m.active),
    onSuccess: (_d, m) => toast.success(m.active ? "لن يظهر في الصفحة الرئيسية" : "سيظهر في الصفحة الرئيسية"),
    onError: (e) => toast.error(errorMessage(e, "تعذّر حفظ التعديل")),
    onSettled: refresh,
  });

  const reorder = useMutation({
    mutationFn: reorderTeam,
    onMutate: async ({ ids }) => {
      await qc.cancelQueries({ queryKey: KEY });
      const prev = qc.getQueryData<TeamMemberAdmin[]>(KEY);
      if (prev) {
        const byId = new Map(prev.map((m) => [m.id, m]));
        qc.setQueryData(KEY, ids.map((id) => byId.get(id)!).filter(Boolean));
      }
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(KEY, ctx.prev);
      toast.error(errorMessage(e, "تعذّر حفظ الترتيب"));
    },
    onSettled: refresh,
  });

  function move(at: number, by: -1 | 1) {
    const was = team.map((m) => m.id);
    const ids = [...was];
    [ids[at], ids[at + by]] = [ids[at + by], ids[at]];
    reorder.mutate({ ids, was });
  }

  const del = useMutation({
    mutationFn: deleteTeamMember,
    onSuccess: () => toast.success("تم الحذف من الفريق"),
    onError: (e) => toast.error(errorMessage(e, "تعذّر الحذف")),
    onSettled: refresh,
  });

  const addButton = canCreate && (
    <Button onClick={() => setCreating(true)}>
      <Plus className="size-[16px]" />
      إضافة شخص
    </Button>
  );

  return (
    <div className="flex flex-col gap-24">
      <PageHeader title="فريق العمل" actions={addButton} />

      {q.isLoading ? (
        <Loader />
      ) : q.isError ? (
        <ErrorState message="تعذّر تحميل الفريق" error={q.error} onRetry={() => q.refetch()} />
      ) : team.length === 0 ? (
        <Card>
          <EmptyState
            icon={UsersRound}
            title="لم تضف أحدًا بعد"
            hint="أضف أول شخص بصورته ونبذة عنه، وسيظهر قسم الفريق في الصفحة الرئيسية."
            action={addButton || undefined}
          />
        </Card>
      ) : (
        <ol className="flex flex-col gap-8">
          {team.map((m, i) => (
            <li
              key={m.id}
              className={`flex flex-wrap items-center gap-12 rounded-cards border px-16 py-12 shadow-card sm:flex-nowrap sm:gap-16 ${
                m.active ? "border-fog bg-pure-white" : "border-dashed border-fog bg-canvas"
              }`}
            >
              {canUpdate && (
                <div className="flex flex-col">
                  <IconButton label="تحريك لأعلى" onClick={() => move(i, -1)} disabled={i === 0 || reorder.isPending}>
                    <ArrowUp className="size-[16px]" />
                  </IconButton>
                  <IconButton
                    label="تحريك لأسفل"
                    onClick={() => move(i, 1)}
                    disabled={i === team.length - 1 || reorder.isPending}
                  >
                    <ArrowDown className="size-[16px]" />
                  </IconButton>
                </div>
              )}
              <Photo of={m} className={`w-[72px] ${m.active ? "" : "opacity-50"}`} />
              <div className="flex min-w-0 flex-1 flex-col gap-4 [overflow-wrap:anywhere]">
                <span className="flex flex-wrap items-center gap-8">
                  <span className={`text-body font-bold ${m.active ? "text-strong" : "text-mid-gray"}`}>{m.name}</span>
                  {!m.active && <Badge tone="warning">مخفي</Badge>}
                  {m.photo_version == null && <Badge tone="warning">بدون صورة، فلن يظهر</Badge>}
                </span>
                {m.job && <span className="text-caption font-semibold text-charcoal">{m.job}</span>}
                <span className="line-clamp-2 text-body-sm text-mid-gray">{m.bio}</span>
              </div>
              <div className="flex w-full shrink-0 items-center justify-end gap-4 sm:w-auto">
                {canUpdate && (
                  <>
                    <IconButton
                      label={m.active ? "إخفاء من الصفحة الرئيسية" : "إظهار في الصفحة الرئيسية"}
                      onClick={() => toggle.mutate(m)}
                      disabled={toggle.isPending && toggle.variables.id === m.id}
                    >
                      {m.active ? <EyeOff className="size-[16px]" /> : <Eye className="size-[16px]" />}
                    </IconButton>
                    <IconButton label="تعديل" onClick={() => setEditing(m)}>
                      <Pencil className="size-[16px]" />
                    </IconButton>
                  </>
                )}
                {canDelete && (
                  <IconButton label="حذف" tone="danger" onClick={() => setDeleting(m)}>
                    <Trash2 className="size-[16px]" />
                  </IconButton>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}

      {(creating || editing) && (
        <MemberEditor
          member={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={refresh}
        />
      )}

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await del.mutateAsync(deleting.id);
        }}
        title="حذف من الفريق"
        message={
          deleting ? `حذف «${deleting.name}» وصورته من الفريق؟ لا يمكن التراجع. لإبعاده مؤقتًا، استخدم الإخفاء.` : ""
        }
        confirmLabel="حذف"
        danger
      />
    </div>
  );
}

/** Through the staff address: the public one has no photos of hidden people. */
const photoPath = (m: TeamMemberAdmin) => (m.photo_version == null ? null : `/team/${m.id}/photo`);

function Photo({ of: m, className }: { of: TeamMemberAdmin; className: string }) {
  return (
    <span className={`block aspect-[4/5] shrink-0 overflow-hidden bg-fog ${className}`} style={{ borderRadius: TEAM_ARCH }}>
      {m.photo_version != null ? (
        <AuthedImage path={photoPath(m)} version={m.photo_version} className="size-full object-cover" />
      ) : (
        <span className="flex size-full items-center justify-center text-mid-gray">
          <UsersRound className="size-[22px]" />
        </span>
      )}
    </span>
  );
}

const BIO_MAX = 400;

function MemberEditor({
  member,
  onClose,
  onSaved,
}: {
  member: TeamMemberAdmin | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<TeamBody>({
    name: member?.name ?? "",
    job: member?.job ?? "",
    bio: member?.bio ?? "",
    active: member?.active ?? true,
  });
  const [picked, setPicked] = useState<Framed | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const file = useRef<HTMLInputElement>(null);
  const current = member && photoPath(member);
  /** The person as this form knows them: what the server compares an edit with. */
  const seen = useRef(member);
  const qc = useQueryClient();

  const set = <K extends keyof TeamBody>(key: K, value: TeamBody[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((x) => ({ ...x, [key]: "" }));
  };

  const save = useMutation({
    mutationFn: async () => {
      const photo = picked && (await framedJpeg(picked));
      const body = { ...form, name: form.name.trim(), job: form.job?.trim() || null, bio: form.bio.trim() };
      const s = seen.current;
      const saved = s
        ? await updateTeamMember(s.id, { ...body, seen: { name: s.name, job: s.job, bio: s.bio, active: s.active } })
        : await createTeamMember(body);
      // The person is saved now: a photo that fails must not look like a failed
      // save, or pressing the button again would add them twice.
      try {
        if (photo) await uploadTeamPhoto(saved.id, photo);
        return { photoError: null as unknown };
      } catch (photoError) {
        return { photoError };
      }
    },
    onSuccess: ({ photoError }) => {
      onSaved();
      if (photoError) {
        toast.error(`تم حفظ البيانات، لكن تعذّر رفع الصورة: ${errorMessage(photoError, "حدث خطأ")}. ارفعها من التعديل`);
      } else {
        toast.success(member ? "تم حفظ التعديل" : "تمت الإضافة إلى الفريق");
      }
      onClose();
    },
    onError: async (e) => {
      const errs = e instanceof ApiError ? e.errors : {};
      if (member && e instanceof ApiError && e.status === 409) {
        // A colleague was here first. What is typed stays, and saving again is a choice.
        onSaved();
        const now = await qc.fetchQuery({ queryKey: KEY, queryFn: listTeam }).catch(() => null);
        seen.current = now?.find((m) => m.id === member.id) ?? seen.current;
      }
      if (["name", "job", "bio"].some((k) => errs[k])) setErrors(errs);
      else toast.error(errorMessage(e, "تعذّر الحفظ"));
    },
  });

  function submit() {
    const missing: Record<string, string> = {};
    if (!picked && !current) missing.photo = "اختر صورة";
    if (!form.name.trim()) missing.name = "اكتب الاسم";
    if (!form.bio.trim()) missing.bio = "اكتب نبذة عنه";
    setErrors(missing);
    if (!Object.keys(missing).length) save.mutate();
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={member ? `تعديل «${member.name}»` : "إضافة شخص للفريق"}
      footer={
        <>
          <Button loading={save.isPending} onClick={submit}>
            {member ? "حفظ" : "إضافة"}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
            إلغاء
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-24 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="mx-auto flex w-[220px] shrink-0 flex-col gap-12 sm:mx-0">
          {picked ? (
            <PhotoFramer value={picked} onChange={setPicked} />
          ) : (
            <button
              type="button"
              onClick={() => file.current?.click()}
              aria-label={current ? "تغيير الصورة" : "اختيار صورة"}
              className={`block aspect-[4/5] w-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50 ${
                current ? "" : "border border-dashed border-accent-line bg-soft-white hover:border-brand"
              }`}
              style={{ borderRadius: TEAM_ARCH }}
            >
              {current ? (
                <AuthedImage path={current} version={member?.photo_version} className="size-full object-cover" />
              ) : (
                <span className="flex size-full flex-col items-center justify-center gap-6 px-16 text-center">
                  <ImagePlus className="size-[28px] text-brand" />
                  <span className="text-body-sm font-semibold text-charcoal">اختر صورة</span>
                  <span className="text-caption text-mid-gray">يُفضّل صورة بالطول</span>
                </span>
              )}
            </button>
          )}
          {errors.photo && <FieldError message={errors.photo} />}
          {picked && <p className="text-center text-caption text-mid-gray">اسحب الصورة لضبط مكان الوجه</p>}
          {(picked || current) && (
            <Button type="button" variant="outline" onClick={() => file.current?.click()}>
              <ImagePlus className="size-[16px]" />
              تغيير الصورة
            </Button>
          )}
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (f.size > 30 * 1024 * 1024) return void toast.error("حجم الصورة أكبر من 30 ميجابايت");
              try {
                setPicked(await framePicture(f, TEAM_PHOTO));
                setErrors((x) => ({ ...x, photo: "" }));
              } catch {
                toast.error("تعذّر قراءة الصورة. استخدم صورة JPG أو PNG");
              }
            }}
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-16">
          <Field
            id="team-name"
            label="الاسم"
            value={form.name}
            maxLength={80}
            onChange={(e) => set("name", e.target.value)}
            error={errors.name || undefined}
          />
          <Field
            id="team-job"
            label="دوره في الفريق (اختياري)"
            placeholder="مثال: مسؤول المتابعة"
            value={form.job ?? ""}
            maxLength={60}
            onChange={(e) => set("job", e.target.value)}
            error={errors.job || undefined}
          />
          <div className="flex flex-col gap-6">
            <FloatField label="نبذة عنه" htmlFor="team-bio" invalid={!!errors.bio}>
              <textarea
                id="team-bio"
                rows={6}
                placeholder=" "
                value={form.bio}
                maxLength={BIO_MAX}
                aria-invalid={errors.bio ? true : undefined}
                onChange={(e) => set("bio", e.target.value)}
                className="field-box resize-none"
              />
            </FloatField>
            <div className="flex items-start justify-between gap-12">
              {errors.bio ? <FieldError message={errors.bio} /> : <span />}
              <bdi dir="ltr" className="font-numeric text-caption text-mid-gray">
                {form.bio.length} / {BIO_MAX}
              </bdi>
            </div>
          </div>
          <div className="rounded-cards border border-fog p-16">
            <Switch checked={form.active} onChange={(v) => set("active", v)} label="ظاهر في الصفحة الرئيسية" />
          </div>
        </div>
      </form>
    </Modal>
  );
}
