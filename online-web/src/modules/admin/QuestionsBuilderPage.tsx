import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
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
} from "@/components/ui";
import { Check, FileQuestion, ImagePlus, Pencil, Plus, RefreshCw, Trash2, X } from "@/components/icons";
import { AuthedImage } from "@/components/AuthedImage";
import { useAuth } from "@/auth/AuthContext";
import { ApiError, errorMessage } from "@/lib/api";
import { asciiDigits } from "@/modules/auth/dynamicFields";
import {
  createQuestion,
  deleteQuestion,
  deleteQuestionImage,
  listQuestions,
  updateQuestion,
  uploadQuestionImage,
  type QuestionBody,
} from "./api";
import type { AdminQuestion, Item } from "./types";

const MULTI_HINT = "يجب أن يختار الطالب كل الإجابات الصحيحة";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/* The server's own limits. */
const MAX_TEXT = 10_000;
const MAX_CHOICE_TEXT = 2_000;
const MAX_CHOICES = 20;

/** "درجة واحدة" / "درجتان" / "3 درجات" / "15 درجة". */
function pointsLabel(n: number): string {
  if (n === 1) return "درجة واحدة";
  if (n === 2) return "درجتان";
  if (n >= 3 && n <= 10) return `${n} درجات`;
  return `${n} درجة`;
}

const imagePath = (q: AdminQuestion) => (q.has_image ? `/questions/${q.id}/image` : null);

export function QuestionsBuilderPage() {
  const { courseId = "", lectureId = "", itemId = "" } = useParams();
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminQuestion | null>(null);
  const [confirmDel, setConfirmDel] = useState<AdminQuestion | null>(null);

  const questionsQ = useQuery({ queryKey: ["questions", itemId], queryFn: () => listQuestions(itemId) });
  // Exam name from the lecture's items list if it is already cached (no extra request).
  const examName = qc.getQueryData<Item[]>(["items", lectureId])?.find((i) => i.id === itemId)?.exam?.name;

  const refresh = (saved?: AdminQuestion) => {
    // Shown at once: a question opened again before the list came back would
    // start from its old version, and the server would refuse that edit.
    if (saved) {
      qc.setQueryData<AdminQuestion[]>(["questions", itemId], (list) =>
        list && (list.some((q) => q.id === saved.id) ? list.map((q) => (q.id === saved.id ? saved : q)) : [...list, saved]),
      );
    }
    qc.invalidateQueries({ queryKey: ["questions", itemId] });
    // The lecture's own page counts the questions: an exam can be published once it has one.
    qc.invalidateQueries({ queryKey: ["items", lectureId] });
  };

  const del = useMutation({
    mutationFn: (id: string) => deleteQuestion(id),
    onSuccess: () => {
      toast.success("تم حذف السؤال");
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حذف السؤال")),
  });

  const canCreate = hasPermission("create:exam:questions");
  const openCreate = () => { setEditing(null); setModalOpen(true); };
  const questions = questionsQ.data ?? [];
  const totalPoints = questions.reduce((sum, q) => sum + (q.points ?? 1), 0);

  return (
    <div className="flex flex-col gap-24">
      <PageHeader
        back={{ to: `/admin/courses/${courseId}/lectures/${lectureId}`, label: "المحتوى" }}
        eyebrow={examName ? "أسئلة الامتحان" : undefined}
        title={examName ?? "أسئلة الامتحان"}
        actions={
          canCreate && (
            <Button onClick={openCreate}>
              <Plus className="size-[16px]" />
              سؤال جديد
            </Button>
          )
        }
      />

      {questions.length > 0 && (
        <div className="flex flex-wrap gap-8">
          <span className="inline-flex items-center gap-6 rounded-pills bg-purple-haze px-12 py-6 text-body-sm font-semibold text-brand">
            عدد الأسئلة: <span className="font-numeric font-semibold">{questions.length}</span>
          </span>
          <span className="inline-flex items-center gap-6 rounded-pills bg-purple-haze px-12 py-6 text-body-sm font-semibold text-brand">
            إجمالي الدرجات: <span className="font-numeric font-semibold">{totalPoints}</span>
          </span>
        </div>
      )}

      {questionsQ.isError ? (
        <ErrorState message="تعذّر تحميل الأسئلة" error={questionsQ.error} onRetry={() => questionsQ.refetch()} />
      ) : questionsQ.isLoading ? (
        <Loader />
      ) : questions.length === 0 ? (
        <Card>
          <EmptyState
            icon={FileQuestion}
            title="لا توجد أسئلة بعد"
            action={
              canCreate && (
                <Button onClick={openCreate}>
                  <Plus className="size-[16px]" />
                  سؤال جديد
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-12">
          {questions.map((q, i) => {
            const correctCount = q.choices.filter((c) => c.is_correct).length;
            return (
              <Card key={q.id}>
                <div className="flex items-start justify-between gap-8">
                  <div className="flex min-w-0 flex-col gap-8">
                    <p className="min-w-0 whitespace-pre-line break-words text-body-sm font-semibold text-strong">
                      <span className="font-numeric text-mid-gray">{i + 1}. </span>
                      {q.text?.trim() || (
                        <span className="font-normal text-mid-gray">{q.has_image ? "(سؤال بالصورة)" : "(سؤال بلا نص ولا صورة، لا يظهر للطلاب)"}</span>
                      )}
                    </p>
                    <div className="flex flex-wrap gap-6">
                      <Badge tone="brand">{pointsLabel(q.points ?? 1)}</Badge>
                      {correctCount > 1 && <Badge tone="neutral">أكثر من إجابة صحيحة</Badge>}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-4">
                    {hasPermission("update:exam:questions") && (
                      <IconButton label="تعديل" onClick={() => { setEditing(q); setModalOpen(true); }}>
                        <Pencil className="size-[16px]" />
                      </IconButton>
                    )}
                    {hasPermission("delete:exam:questions") && (
                      <IconButton label="حذف" tone="danger" onClick={() => setConfirmDel(q)}>
                        <Trash2 className="size-[16px]" />
                      </IconButton>
                    )}
                  </div>
                </div>
                {q.has_image && (
                  <AuthedImage
                    path={imagePath(q)}
                    version={q.image_version}
                    alt={`صورة السؤال ${i + 1}`}
                    className="mt-12 max-h-[260px] w-auto max-w-full rounded-buttons border border-fog bg-canvas object-contain"
                  />
                )}
                <ul className="mt-12 flex flex-col gap-4">
                  {q.choices.map((c) => (
                    <li key={c.id} className="flex items-center gap-8 text-body-sm">
                      {c.is_correct ? (
                        <Check className="size-[16px] shrink-0 text-success-fg" aria-label="إجابة صحيحة" />
                      ) : (
                        <X className="size-[16px] shrink-0 text-mid-gray" aria-hidden />
                      )}
                      <span className={`min-w-0 break-words ${c.is_correct ? "font-semibold text-success-fg" : "text-charcoal"}`}>{c.text}</span>
                    </li>
                  ))}
                </ul>
                {correctCount > 1 && <p className="mt-8 text-caption text-mid-gray">{MULTI_HINT}</p>}
              </Card>
            );
          })}
        </div>
      )}

      <QuestionModal open={modalOpen} examItemId={itemId} question={editing} onSaved={refresh} onClose={() => setModalOpen(false)} />
      <ConfirmDialog
        open={confirmDel != null}
        onClose={() => setConfirmDel(null)}
        onConfirm={() => del.mutateAsync(confirmDel!.id)}
        title="حذف السؤال"
        message="حذف هذا السؤال؟ لا يمكن التراجع."
        confirmLabel="حذف"
        danger
      />
    </div>
  );
}

/** `id` = the saved choice this row edits (absent for rows added here); sent back so the server edits it in place. */
type ChoiceRow = { id?: string; text: string; is_correct: boolean };

const emptyChoices = (): ChoiceRow[] => Array.from({ length: 4 }, () => ({ text: "", is_correct: false }));

/** Shrinks a picture to at most `max` px on its long side (no cropping) and
 *  re-encodes it as JPEG, so uploads stay small. The server re-encodes again. */
async function fitJpeg(file: Blob, max = 1600, quality = 0.88): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("تعذّر قراءة الصورة. اختر صورة أخرى");
  });
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; // transparent PNGs get a white backdrop
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("تعذّر تجهيز الصورة"))), "image/jpeg", quality),
  );
}

function QuestionModal({
  open,
  examItemId,
  question,
  onSaved,
  onClose,
}: {
  open: boolean;
  examItemId: string;
  question: AdminQuestion | null;
  /** The list on the page is out of date now; `saved` = the question as it is now, when known. */
  onSaved: (saved?: AdminQuestion) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [points, setPoints] = useState("1");
  const [choices, setChoices] = useState<ChoiceRow[]>(emptyChoices);
  /** A newly picked picture, uploaded after the question itself is saved. */
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  /** The saved picture is to be deleted on save. */
  const [removed, setRemoved] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setSubmitted(false);
    setPendingFile(null);
    setRemoved(false);
    if (question) {
      setText(question.text ?? "");
      setPoints(String(question.points ?? 1));
      setChoices(question.choices.map((c) => ({ id: c.id, text: c.text, is_correct: c.is_correct })));
    } else {
      setText("");
      setPoints("1");
      setChoices(emptyChoices());
    }
  }, [open, question]);

  // Local preview of the picked file; the URL is released when it changes.
  useEffect(() => {
    if (!pendingFile) {
      setPendingUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingFile);
    setPendingUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingFile]);

  const savedImage = !!question?.has_image && !removed && !pendingFile;
  const hasImage = !!pendingFile || savedImage;

  const filled = choices.filter((c) => c.text.trim());
  const correctCount = choices.filter((c) => c.is_correct).length;
  const pointsNum = Number(points);
  const errors = {
    content: !text.trim() && !hasImage ? "اكتب نص السؤال أو أضف صورة" : undefined,
    points: !points || !Number.isInteger(pointsNum) || pointsNum < 1 || pointsNum > 100 ? "الدرجة من 1 إلى 100" : undefined,
    choices:
      filled.length < 2
        ? "اكتب اختيارين على الأقل"
        : choices.some((c) => c.is_correct && !c.text.trim())
          ? "اكتب نص كل إجابة محددة كصحيحة"
          : !filled.some((c) => c.is_correct)
            ? "حدد إجابة صحيحة واحدة على الأقل"
            : undefined,
  };
  const invalid = !!(errors.content || errors.points || errors.choices);

  const save = useMutation({
    mutationFn: async () => {
      const body: QuestionBody = {
        text: text.trim(),
        points: pointsNum,
        choices: filled.map((c) => ({ ...(c.id ? { id: c.id } : {}), text: c.text.trim(), is_correct: c.is_correct })),
        version: question?.version,
      };
      if (question && pendingFile && !body.text) {
        // Text replaced by a picture: the picture goes first, so the question is
        // never without both (the server refuses that for an exam's last one).
        const pictured = await uploadQuestionImage(question.id, await fitJpeg(pendingFile), question.version);
        try {
          return await updateQuestion(question.id, { ...body, version: pictured.version });
        } catch (e) {
          throw Object.assign(new Error("text"), { onlyImage: pictured, cause: e });
        }
      }
      const saved = question ? await updateQuestion(question.id, body) : await createQuestion(examItemId, body);
      try {
        if (pendingFile) return await uploadQuestionImage(saved.id, await fitJpeg(pendingFile));
        if (removed && question?.has_image) return await deleteQuestionImage(saved.id);
        return saved;
      } catch (e) {
        // The question itself is saved; only the picture step failed.
        throw Object.assign(new Error("image"), { withoutImage: saved, cause: e });
      }
    },
    onSuccess: (saved) => {
      toast.success(question ? "تم الحفظ" : "تمت الإضافة");
      onSaved(saved);
      onClose();
    },
    onError: (e) => {
      const err = e as Error & { withoutImage?: AdminQuestion; onlyImage?: AdminQuestion; cause?: unknown };
      if (err.onlyImage) {
        onSaved(err.onlyImage);
        toast.error("تم حفظ الصورة، لكن تعذّر حفظ باقي السؤال. افتح السؤال وحاول مرة أخرى.");
        onClose();
        return;
      }
      if (err.withoutImage) {
        onSaved(err.withoutImage);
        const detail = err.cause instanceof Error && /[؀-ۿ]/.test(err.cause.message) ? ` (${err.cause.message})` : "";
        toast.error(`تم حفظ السؤال، لكن تعذّر تحديث الصورة${detail}. افتح السؤال وحاول مرة أخرى.`);
        onClose();
        return;
      }
      toast.error(errorMessage(e, "تعذّر حفظ السؤال"));
      // Changed or deleted by somebody else: the page behind shows it, and this
      // window stays open so nothing typed here is lost.
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) onSaved();
    },
  });

  /** Not while saving: the answer would then close whatever was opened next. */
  const close = () => {
    if (!save.isPending) onClose();
  };

  function submit() {
    setSubmitted(true);
    if (!invalid) save.mutate();
  }

  function pickFile(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      toast.error("اختر ملف صورة (JPG أو PNG)");
      return;
    }
    if (f.size > MAX_IMAGE_BYTES) {
      toast.error("حجم الصورة أكبر من 10 ميجابايت");
      return;
    }
    setPendingFile(f);
  }
  function removeImage() {
    setPendingFile(null);
    if (question?.has_image) setRemoved(true);
  }

  function toggleCorrect(idx: number) {
    setChoices((cs) => cs.map((c, i) => (i === idx ? { ...c, is_correct: !c.is_correct } : c)));
  }
  function setChoiceText(idx: number, v: string) {
    setChoices((cs) => cs.map((c, i) => (i === idx ? { ...c, text: v } : c)));
  }
  function addChoice() {
    setChoices((cs) => [...cs, { text: "", is_correct: false }]);
  }
  function removeChoice(idx: number) {
    setChoices((cs) => (cs.length <= 2 ? cs : cs.filter((_, i) => i !== idx)));
  }

  return (
    <Modal
      open={open}
      onClose={close}
      wide
      title={question ? "تعديل سؤال" : "سؤال جديد"}
      footer={
        <>
          <Button loading={save.isPending} onClick={submit}>
            {question ? "حفظ" : "إضافة"}
          </Button>
          <Button variant="ghost" onClick={close} disabled={save.isPending}>إلغاء</Button>
        </>
      }
    >
      <div className="flex flex-col gap-16">
        <FloatField label="نص السؤال" htmlFor="question-text" invalid={submitted && !!errors.content}>
          <textarea
            id="question-text"
            placeholder=" "
            rows={3}
            maxLength={MAX_TEXT}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="field-box min-h-[88px] resize-y"
          />
        </FloatField>

        {/* Picture: optional, alone or with the text. */}
        <div className="flex flex-col gap-8">
          <span className="text-caption font-semibold text-charcoal">صورة السؤال (اختياري)</span>
          {hasImage ? (
            <div className="flex flex-wrap items-end gap-12">
              {pendingUrl ? (
                <img src={pendingUrl} alt="صورة السؤال" className="max-h-[180px] w-auto max-w-full rounded-buttons border border-fog bg-canvas object-contain" />
              ) : (
                question && (
                  <AuthedImage
                    path={imagePath(question)}
                    version={question.image_version}
                    alt="صورة السؤال"
                    className="max-h-[180px] w-auto min-w-[120px] max-w-full rounded-buttons border border-fog bg-canvas object-contain"
                  />
                )
              )}
              <div className="flex gap-8">
                <Button variant="outline" onClick={() => fileRef.current?.click()}>
                  <RefreshCw className="size-[16px]" />
                  تغيير
                </Button>
                <Button variant="ghost" onClick={removeImage} className="!text-danger-fg hover:!bg-danger-soft">
                  <Trash2 className="size-[16px]" />
                  إزالة
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex flex-col items-center justify-center gap-6 rounded-buttons border border-dashed border-field-line bg-soft-white px-16 py-20 text-center hover:border-accent-line hover:bg-purple-haze"
            >
              <ImagePlus className="size-[26px] text-brand" aria-hidden />
              <span className="text-body-sm font-semibold text-charcoal">إضافة صورة</span>
              <span className="text-caption text-mid-gray">JPG أو PNG، حتى 10 ميجابايت</span>
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              pickFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {submitted && errors.content && <FieldError message={errors.content} />}
        </div>

        <div className="w-full sm:w-[180px]">
          <Field
            label="درجة السؤال"
            name="question-points"
            inputMode="numeric"
            dir="ltr"
            maxLength={3}
            value={points}
            error={submitted ? errors.points : undefined}
            onChange={(e) => setPoints(asciiDigits(e.target.value).replace(/\D/g, ""))}
            onBlur={() => {
              const n = Number(points);
              if (points && n > 100) setPoints("100");
              else if (points && n < 1) setPoints("1");
            }}
          />
        </div>

        <div className="flex flex-col gap-8">
          <div className="flex items-center justify-between gap-8">
            <span id="choices-label" className="text-caption font-semibold text-charcoal">
              الاختيارات (حدد الإجابة الصحيحة، ويمكن تحديد أكثر من واحدة)
            </span>
            <Button variant="ghost" onClick={addChoice} disabled={choices.length >= MAX_CHOICES}>
              <Plus className="size-[16px]" />
              اختيار
            </Button>
          </div>
          <div role="group" aria-labelledby="choices-label" className="flex flex-col gap-8">
            {choices.map((c, i) => (
              <div key={i} className="flex items-center gap-8">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={c.is_correct}
                  aria-label={`إجابة صحيحة: اختيار ${i + 1}`}
                  title="إجابة صحيحة"
                  onClick={() => toggleCorrect(i)}
                  className={`flex size-[26px] shrink-0 items-center justify-center rounded-tags border ${
                    c.is_correct ? "border-aubergine bg-aubergine text-white" : "border-steel bg-pure-white hover:border-aubergine hover:bg-purple-haze"
                  }`}
                >
                  {c.is_correct && <Check className="size-[15px]" strokeWidth={3} />}
                </button>
                <input
                  value={c.text}
                  maxLength={MAX_CHOICE_TEXT}
                  onChange={(e) => setChoiceText(i, e.target.value)}
                  placeholder={`اختيار ${i + 1}`}
                  aria-label={`نص الاختيار ${i + 1}`}
                  className="field-box min-w-0 flex-1"
                />
                <IconButton label="حذف الاختيار" tone="danger" disabled={choices.length <= 2} onClick={() => removeChoice(i)}>
                  <Trash2 className="size-[16px]" />
                </IconButton>
              </div>
            ))}
          </div>
          {correctCount > 1 && (
            <p className="rounded-buttons bg-purple-haze px-12 py-8 text-caption font-semibold text-brand">{MULTI_HINT}</p>
          )}
          {submitted && errors.choices && <FieldError message={errors.choices} />}
        </div>
      </div>
    </Modal>
  );
}
