// The platform as an app of its own on a laptop or a phone, and the bells'
// notices shown by that device even while the platform is closed.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { useAuth } from "@/auth/AuthContext";
import { BellOff, BellRing, MonitorDown } from "@/components/icons";
import { Button, Modal } from "@/components/ui";
import { installApp, isInstalled, isIos, registerServiceWorker, useCanInstall } from "@/lib/pwa";
import { asset } from "@/lib/asset";
import { enablePush, pushAvailable, syncPush, usePushState } from "@/lib/push";

/** A path on this site: "/x", never "//host" or "/\host" (another site). */
const IN_APP = /^\/(?![/\\])/;

/**
 * The plumbing while somebody is signed in: the worker, the device's
 * subscription kept current, a tapped notification opening its screen in the
 * open window, and the bells refreshing the moment a notice arrives.
 */
export function DeviceSync() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    if (user) registerServiceWorker();
  }, [user]);

  // An allowed device is (re)subscribed on every start and sign-in, and again
  // when the line comes back: nothing for anyone to press twice.
  useEffect(() => {
    if (!user) return;
    const sync = () => void syncPush().catch(() => {});
    sync();
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, [user]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { type?: string; url?: string; state?: unknown } | null;
      if (data?.type === "online:open" && typeof data.url === "string" && IN_APP.test(data.url)) {
        // Mid-exam nothing leaves the page: the last answer may still be on its way.
        if (window.location.pathname.startsWith(asset("user/exams/"))) return;
        // Moving in-app, not reloading, keeps anything half-typed on the current screen.
        navigate(data.url, { state: data.state ?? undefined });
      } else if (data?.type === "online:notification") {
        qc.invalidateQueries({ queryKey: ["my-replies"] });
        qc.invalidateQueries({ queryKey: ["new-lectures"] });
        qc.invalidateQueries({ queryKey: ["comments", "unread"] });
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [navigate, qc]);

  return null;
}

/**
 * «تثبيت التطبيق»: shown only while the browser offers to install (Chrome and
 * Edge on a laptop or Android), or on an iPhone outside the installed app,
 * which gets the home-screen steps instead.
 */
export function InstallAppButton({ className = "", label = false }: { className?: string; label?: boolean }) {
  const canInstall = useCanInstall();
  const [iosHelp, setIosHelp] = useState(false);
  const iosNotInstalled = isIos() && !isInstalled();
  if (!canInstall && !iosNotInstalled) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => (canInstall ? void installApp() : setIosHelp(true))}
        aria-label="تثبيت التطبيق"
        title="تثبيت المنصة كتطبيق على هذا الجهاز"
        className={className}
      >
        <MonitorDown className="size-[20px] shrink-0" aria-hidden />
        {label && "تثبيت التطبيق"}
      </button>
      <IosInstallSteps open={iosHelp} onClose={() => setIosHelp(false)} />
    </>
  );
}

function IosInstallSteps({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="تثبيت التطبيق على الآيفون">
      <ol className="flex list-decimal flex-col gap-8 ps-20 text-body-sm leading-relaxed text-charcoal">
        <li>افتح المنصة من متصفح Safari.</li>
        <li>اضغط زر المشاركة أسفل الشاشة.</li>
        <li>اختر «إضافة إلى الشاشة الرئيسية»، ثم «إضافة».</li>
        <li>افتح المنصة من أيقونتها الجديدة، ثم فعّل الإشعارات.</li>
      </ol>
      <p className="mt-16 rounded-buttons bg-purple-haze p-12 text-caption leading-relaxed text-charcoal">
        تعمل الإشعارات على الآيفون بعد التثبيت فقط، بدءًا من iOS 16.4.
      </p>
    </Modal>
  );
}

/** Whether the server sends device notifications at all (it needs its keys). */
function useServerPush(): boolean {
  const { user } = useAuth();
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void pushAvailable().then((ok) => live && setOn(ok));
    return () => {
      live = false;
    };
  }, [user?.id]);
  return on;
}

/**
 * The offer to show notifications on this device, until it is answered:
 * a button while the browser hasn't asked yet, the iPhone's install-first note,
 * or how to undo a refusal. Nothing once they are on, or where they can't work.
 */
export function PushOffer({ tone = "light", className = "" }: { tone?: "light" | "dark"; className?: string }) {
  const push = usePushState();
  const serverPush = useServerPush();
  const [busy, setBusy] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);
  if (!serverPush || push === "on" || push === "unsupported") return null;

  const dark = tone === "dark";
  const box = `flex flex-col gap-8 rounded-[12px] p-12 text-start ${dark ? "bg-white/[0.06] text-lavender-mist" : "bg-purple-haze text-charcoal"} ${className}`;
  const head = `flex items-center gap-8 text-body-sm font-semibold ${dark ? "text-white" : "text-strong"}`;

  async function turnOn() {
    setBusy(true);
    try {
      const result = await enablePush();
      if (result === "on") toast.success("تم تفعيل الإشعارات على هذا الجهاز");
      else if (result === "denied") toast.error("المتصفح يحظر الإشعارات. فعّلها من إعدادات الموقع");
    } catch {
      toast.error("تعذّر تفعيل الإشعارات. حاول مرة أخرى");
    } finally {
      setBusy(false);
    }
  }

  if (push === "denied") {
    return (
      <div className={box}>
        <p className={head}>
          <BellOff className="size-[16px] shrink-0" aria-hidden />
          الإشعارات محظورة على هذا الجهاز
        </p>
        <p className="text-caption leading-relaxed">
          اضغط على الرمز بجوار عنوان الموقع، واسمح بـ«الإشعارات»، ثم أعد فتح المنصة.
        </p>
      </div>
    );
  }

  if (push === "ios-install") {
    return (
      <div className={box}>
        <p className={head}>
          <BellRing className="size-[16px] shrink-0" aria-hidden />
          الإشعارات على الآيفون
        </p>
        <p className="text-caption leading-relaxed">ثبّت المنصة على الشاشة الرئيسية أولًا، ثم فعّل الإشعارات من داخل التطبيق.</p>
        <Button variant="outline" className="!py-6" onClick={() => setIosHelp(true)}>
          كيف أثبّتها؟
        </Button>
        <IosInstallSteps open={iosHelp} onClose={() => setIosHelp(false)} />
      </div>
    );
  }

  return (
    <div className={box}>
      <p className={head}>
        <BellRing className="size-[16px] shrink-0" aria-hidden />
        استقبل الإشعارات على جهازك
      </p>
      <p className="text-caption leading-relaxed">حتى عندما تكون المنصة مغلقة، على الهاتف أو الكمبيوتر.</p>
      <Button className="!py-6" loading={busy} onClick={() => void turnOn()}>
        تفعيل الإشعارات
      </Button>
    </div>
  );
}
