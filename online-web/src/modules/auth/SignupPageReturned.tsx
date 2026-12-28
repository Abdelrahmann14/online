import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, FieldError } from "@/components/ui";
import { Pencil } from "@/components/icons";
import { api, errorMessage } from "@/lib/api";
import type { Answers } from "./dynamicFields";

/** A request staff sent back for correction, as the student wrote it. */
export type ReturnedRequest = {
  /** What staff asked to correct. */
  reason: string | null;
  first_name: string;
  second_name: string;
  email: string;
  phone: string | null;
  gender: "male" | "female" | null;
  grade_id: string | null;
  answers: Answers;
};

/* On its way from the sign-in page to the form. In memory only, because of the
   password: a refresh drops it, and the student types it again. */
let onItsWay: { request: ReturnedRequest; password: string } | null = null;
export const arrivedRequest = () => onItsWay;
export const forgetArrived = () => {
  onItsWay = null;
};

/** On the sign-in page, under "your request was sent back": opens the form with what they wrote. */
export function EditReturnedRequest({ email, password }: { email: string; password: string }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    setBusy(true);
    setError(null);
    try {
      const request = await api.post<ReturnedRequest>("/auth/signup/returned", { email: email.trim(), password });
      onItsWay = { request, password };
      navigate("/signup", { state: { ...(state as object | null), returned: request.reason ?? "" } });
    } catch (e) {
      setError(errorMessage(e, "تعذّر فتح طلبك. حاول مرة أخرى"));
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <Button type="button" variant="outline" loading={busy} onClick={open} className="w-full">
        <Pencil className="size-[16px]" />
        تعديل الطلب وإعادة إرساله
      </Button>
      {error && <FieldError message={error} />}
    </div>
  );
}
