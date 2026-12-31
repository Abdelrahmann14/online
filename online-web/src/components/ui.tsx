// Shared UI kit. Hand-rolled, no headless dependency, styled with the
// Slack-derived tokens. RTL-aware (logical properties).
import {
  cloneElement,
  forwardRef,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { site } from "@/config/site";
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Loader2,
  RefreshCw,
  Search,
  WifiOff,
  X,
  type LucideIcon,
} from "lucide-react";

/* ────────────────────────────── Button ────────────────────────────── */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "outline" | "danger";
  loading?: boolean;
};

export function Button({
  variant = "primary",
  loading = false,
  disabled,
  children,
  className = "",
  ...rest
}: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-8 rounded-buttons px-20 py-10 text-body-sm font-semibold transition-all duration-150 active:translate-y-px disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/60 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas";
  const solid = "shadow-[0_2px_8px_-1px_rgba(29,28,29,0.3)] hover:shadow-[0_4px_14px_-2px_rgba(29,28,29,0.38)] hover:-translate-y-px";
  const styles = {
    primary: `bg-aubergine text-white ${solid} hover:bg-plum-shadow`,
    ghost: "bg-transparent text-brand hover:bg-purple-haze",
    outline: "border border-accent-line bg-pure-white text-brand shadow-subtle-2 hover:bg-purple-haze",
    danger: `bg-danger text-white ${solid} hover:opacity-90`,
  }[variant];
  return (
    <button className={`${base} ${styles} ${className}`} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading && <Loader2 className="size-[16px] animate-spin" />}
      {children}
    </button>
  );
}

/* ─────────────────────────────── Card ─────────────────────────────── */

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-cards border border-fog bg-pure-white p-16 shadow-card sm:p-24 ${className}`}>
      {children}
    </div>
  );
}

/* ────────────────────────────── Field ─────────────────────────────── */

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
};

export const Field = forwardRef<HTMLInputElement, InputProps>(function Field(
  { label, error, id, className = "", ...rest },
  ref,
) {
  // Without an id or name the label still needs something to point at.
  const autoId = useId();
  const inputId = id ?? rest.name ?? autoId;
  const input = (
    <input
      ref={ref}
      id={inputId}
      className={`field-box ${className}`}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${inputId}-error` : undefined}
      {...rest}
      // A placeholder is required for the float-on-value rule (:placeholder-shown).
      placeholder={rest.placeholder || " "}
    />
  );
  return (
    <div className="flex flex-col gap-6">
      {label ? (
        <FloatField label={label} htmlFor={inputId} invalid={!!error}>
          {input}
        </FloatField>
      ) : (
        input
      )}
      {error && <FieldError id={`${inputId}-error`} message={error} />}
    </div>
  );
});

/** Floating-label frame: the label rests inside the control and rides up onto
 *  the top border on focus or once there is a value. `filled` is for controls
 *  that are not text inputs (dropdowns, date picker); text inputs are detected
 *  from their value in CSS. */
export function FloatField({
  label,
  htmlFor,
  filled,
  invalid,
  icon,
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  filled?: boolean;
  invalid?: boolean;
  /** Control has a leading icon: the resting label starts after it. */
  icon?: boolean;
  children: ReactNode;
}) {
  // No htmlFor: link the label to the single child control, giving it an id if needed.
  const autoId = useId();
  let control = children;
  let forId = htmlFor;
  if (!forId && isValidElement<{ id?: string }>(children)) {
    forId = children.props.id ?? autoId;
    if (!children.props.id) control = cloneElement(children as ReactElement<{ id?: string }>, { id: autoId });
  }
  return (
    <div
      className="field"
      data-filled={filled ? "true" : undefined}
      data-invalid={invalid ? "true" : undefined}
      data-icon={icon ? "" : undefined}
    >
      {control}
      <label htmlFor={forId} className="field-label">
        {label}
      </label>
    </div>
  );
}

export function FieldError({ message, id }: { message: string; id?: string }) {
  return (
    <p id={id} className="flex items-center gap-6 text-caption text-danger-fg">
      <AlertCircle className="size-[16px] shrink-0" aria-hidden />
      {message}
    </p>
  );
}

/* ────────────────────────────── Loader ────────────────────────────── */
// The one loading indicator: the platform logo filling with water (the Center
// app's loader). A faint copy is always on so the face reads from the first
// frame; the full-colour copy shows only under a water line that rises and
// recedes in a calm loop, its top edge rippling from two waves at different
// speeds. Always dead-centre of the screen (fixed, portalled to <body> so no
// transformed parent can move it), click-through, and only ONE is drawn however
// many sections are loading at once. Animation lives in index.css (.logofill*).

/** A run of `n` half-waves from x0, closed far below so it fills downward. */
function wavePath(x0: number, half: number, amp: number, n: number) {
  let d = `M${x0} 0`;
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? amp : -amp;
    d += `c${half / 3} ${s} ${(2 * half) / 3} ${s} ${half} 0`;
  }
  return `${d}L${x0 + n * half} 900L${x0} 900Z`;
}
// Each wave slides by exactly one period (see .logofill__wave-*), so the loop is seamless.
const WAVE_A = wavePath(-768, 128, 16, 12);
const WAVE_B = wavePath(-576, 96, 11, 14);

let loaderSeq = 0;
const mountedLoaders: number[] = [];
const loaderSubs = new Set<() => void>();
const notifyLoaders = () => loaderSubs.forEach((f) => f());

/** True only for the oldest mounted Loader, so stacked loads draw one logo. */
function useFirstLoader() {
  const [id] = useState(() => ++loaderSeq);
  const [first, setFirst] = useState(false);
  useEffect(() => {
    const sync = () => setFirst(mountedLoaders[0] === id);
    mountedLoaders.push(id);
    loaderSubs.add(sync);
    notifyLoaders();
    return () => {
      mountedLoaders.splice(mountedLoaders.indexOf(id), 1);
      loaderSubs.delete(sync);
      notifyLoaders();
    };
  }, [id]);
  return first;
}

/** The logo glyph alone (also used by index.html's first-paint copy). */
export function LogoFill({ size = 120 }: { size?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const maskId = `lfmask-${uid}`;
  if (!site.hubImage) {
    return (
      <span
        className="flex items-center justify-center rounded-cards bg-gold text-heading font-bold text-ink animate-soft-pulse"
        style={{ width: size * 0.6, height: size * 0.6 }}
        aria-hidden
      >
        {site.initial}
      </span>
    );
  }
  return (
    <svg viewBox="0 0 512 512" className="logofill" style={{ width: size, height: size }} aria-hidden>
      <defs>
        <mask id={maskId}>
          <g className="logofill__rise">
            <path className="logofill__wave-a" fill="#fff" d={WAVE_A} />
            <path className="logofill__wave-b" fill="#fff" d={WAVE_B} />
          </g>
        </mask>
      </defs>
      <image className="logofill__ghost" href={site.hubImage} width="512" height="512" />
      <image mask={`url(#${maskId})`} href={site.hubImage} width="512" height="512" />
    </svg>
  );
}

export function Loader({ label = "جارٍ التحميل" }: { label?: string }) {
  const first = useFirstLoader();
  if (!first) return null;
  return createPortal(
    <div
      className="pointer-events-none fixed inset-0 z-[70] grid place-items-center animate-loader-in"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <LogoFill />
    </div>,
    document.body,
  );
}

/* ────────────────────────────── Badge ─────────────────────────────── */

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "success" | "danger" | "brand" | "gold" | "warning" | "info";
}) {
  const styles = {
    neutral: "bg-fog text-charcoal",
    success: "bg-success-soft text-success-fg",
    danger: "bg-danger-soft text-danger-fg",
    brand: "bg-purple-haze text-brand",
    gold: "bg-gold-soft text-gold-fg",
    warning: "bg-gold-soft text-warning-fg",
    info: "bg-info-soft text-info-fg",
  }[tone];
  return <span className={`inline-flex items-center rounded-badges px-10 py-4 text-caption font-semibold ${styles}`}>{children}</span>;
}

/* ────────────────────────────── Modal ─────────────────────────────── */

/** Open modals, oldest first: Escape closes only the topmost (e.g. a
 *  ConfirmDialog opened over a form modal). */
const modalStack: symbol[] = [];

/** Escape presses that belong to an open list or date picker: they close it,
 *  not the form under it with everything typed there. */
const popoverEscapes = new WeakSet<Event>();

const FOCUSABLE =
  'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/** Tabbable elements inside `root`, in order (hidden ones skipped). */
function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el.getClientRects().length > 0 && !el.closest("[inert]"),
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide = false,
  dismissible = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** Close on a backdrop click too: only for read-only dialogs. */
  dismissible?: boolean;
}) {
  // Own stack slot for as long as this modal is open.
  const [token] = useState(() => Symbol("modal"));
  useEffect(() => {
    if (!open) return;
    modalStack.push(token);
    return () => {
      const i = modalStack.lastIndexOf(token);
      if (i >= 0) modalStack.splice(i, 1);
    };
  }, [open, token]);

  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);

  // While its own button is at work the dialog stays: closing it would look like
  // cancelling, and the answer would then close whatever was opened after it.
  const close = useCallback(() => {
    if (!footerRef.current?.querySelector('[aria-busy="true"]')) onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && modalStack[modalStack.length - 1] === token && !popoverEscapes.has(e)) close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close, token]);

  // Focus moves into the dialog on open and back to whatever had it before
  // once the dialog closes. The dialog itself takes it (unless a child used
  // autoFocus): no phone keyboard pops up, and Enter never lands on a
  // destructive confirm button by accident; Tab goes on to the controls.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = dialogRef.current;
    if (root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    return () => {
      if (previous && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);

  // Tab / Shift+Tab cycle inside the topmost dialog only.
  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key !== "Tab" || modalStack[modalStack.length - 1] !== token) return;
    const root = dialogRef.current;
    if (!root) return;
    const all = focusables(root);
    if (!all.length) {
      e.preventDefault();
      root.focus();
      return;
    }
    const first = all[0];
    const last = all[all.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === root || !root.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !root.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  }

  if (!open) return null;
  // Backdrop click does NOTHING by default (plan §8.2) so typed input is never lost.
  return createPortal(
    <div
      data-modal
      onMouseDown={(e) => {
        if (dismissible && e.target === e.currentTarget) close();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-16 backdrop-blur-sm animate-fade-in"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={`group/modal flex max-h-full w-full sm:max-h-[92%] ${wide ? "max-w-3xl" : "max-w-lg"} flex-col overflow-hidden rounded-cards bg-pure-white shadow-pop outline-none animate-scale-in`}
      >
        <div className="flex items-center justify-between gap-12 border-b border-fog bg-canvas px-24 py-16">
          <h2 id={titleId} className="min-w-0 text-body font-bold text-strong [overflow-wrap:anywhere]">{title}</h2>
          <button
            type="button"
            onClick={close}
            className="shrink-0 rounded-buttons p-6 text-mid-gray transition hover:bg-purple-haze hover:text-strong group-has-[[data-modal-footer]_[aria-busy=true]]/modal:cursor-not-allowed group-has-[[data-modal-footer]_[aria-busy=true]]/modal:opacity-40"
            aria-label="إغلاق"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-24 py-20">{children}</div>
        {footer && (
          <div ref={footerRef} data-modal-footer className="flex flex-wrap justify-start gap-8 border-t border-fog px-24 py-16">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = "تأكيد",
  danger = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch {
      // The caller's mutation already reports the failure (toast); keep the
      // dialog open so the user can retry or cancel.
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant={danger ? "danger" : "primary"} loading={busy} onClick={confirm}>
            {confirmLabel}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            إلغاء
          </Button>
        </>
      }
    >
      <p className="text-body-sm text-charcoal [overflow-wrap:anywhere]">{message}</p>
    </Modal>
  );
}

/* ───────────────────────────── Select ─────────────────────────────── */

export type Option = { value: string; label: string };

export function Select({
  value,
  onChange,
  options,
  placeholder = "اختر...",
  label,
  error,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  options: Option[];
  placeholder?: string;
  label?: string;
  error?: string;
}) {
  const selected = options.find((o) => o.value === value) ?? null;
  // A custom placeholder carries meaning (e.g. "الكل" in filters): keep it
  // visible with the label raised. The generic "اختر..." gives way to the label.
  const meaningful = placeholder !== "اختر...";
  return (
    <div className="flex flex-col gap-6">
      <Dropdown
        label={label}
        filled={!!selected || meaningful}
        trigger={(open) => (
          <span className={`flex-1 truncate text-start ${selected ? "text-strong" : meaningful ? "text-charcoal" : "text-steel"}`}>
            {selected ? selected.label : !label || open || meaningful ? placeholder : "\u00a0"}
          </span>
        )}
        error={error}
      >
        {(close, listId) => (
          <ul id={listId} role="listbox" aria-label={label} className="max-h-64 overflow-y-auto">
            {options.map((o) => (
              <li key={o.value} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={o.value === value}
                  tabIndex={-1}
                  onClick={() => {
                    onChange(o.value);
                    close();
                  }}
                  className={`flex w-full items-center justify-between gap-8 rounded-[8px] px-12 py-8 text-start text-body-sm transition ${
                    o.value === value ? "bg-purple-haze font-semibold text-brand" : "text-charcoal hover:bg-purple-haze"
                  }`}
                >
                  <span className="min-w-0 [overflow-wrap:anywhere]">{o.label}</span>
                  {o.value === value && <Check className="size-[16px] shrink-0" aria-hidden />}
                </button>
              </li>
            ))}
            {options.length === 0 && <li className="px-12 py-8 text-caption text-mid-gray">لا توجد خيارات</li>}
          </ul>
        )}
      </Dropdown>
      {error && <FieldError message={error} />}
    </div>
  );
}

export function MultiSelect({
  values,
  onChange,
  options,
  placeholder = "اختر...",
  label,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  options: Option[];
  placeholder?: string;
  label?: string;
}) {
  const selectedLabels = options.filter((o) => values.includes(o.value)).map((o) => o.label);
  function toggle(v: string) {
    onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
  }
  return (
    <div className="flex flex-col gap-6">
      <Dropdown
        label={label}
        filled={selectedLabels.length > 0}
        trigger={(open) => (
          <span className={`flex-1 truncate text-start ${selectedLabels.length ? "text-strong" : "text-steel"}`}>
            {selectedLabels.length ? selectedLabels.join("، ") : !label || open ? placeholder : "\u00a0"}
          </span>
        )}
      >
        {(_close, listId) => (
          <ul id={listId} role="listbox" aria-multiselectable aria-label={label} className="max-h-64 overflow-y-auto">
            {options.map((o) => (
              <li key={o.value} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={values.includes(o.value)}
                  tabIndex={-1}
                  onClick={() => toggle(o.value)}
                  className="flex w-full items-center gap-8 rounded-[8px] px-12 py-8 text-start text-body-sm text-charcoal transition hover:bg-purple-haze"
                >
                  <span
                    className={`flex size-[16px] shrink-0 items-center justify-center rounded-tags border ${
                      values.includes(o.value) ? "border-aubergine bg-aubergine text-white" : "border-mid-gray"
                    }`}
                  >
                    {values.includes(o.value) && <Check className="size-3" />}
                  </span>
                  {o.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Dropdown>
    </div>
  );
}

/** Shared portal dropdown: positions a panel under the trigger, closes on
 *  outside click / Escape. From the keyboard: Enter, Space or an arrow opens it
 *  on the chosen option, arrows move, Tab closes it and goes on. */
function Dropdown({
  trigger,
  children,
  error,
  label,
  filled,
}: {
  trigger: (open: boolean) => ReactNode;
  children: (close: () => void, listId: string) => ReactNode;
  error?: string;
  label?: string;
  filled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const listId = `${id}-list`;
  // Under its own field (above it near the bottom of the screen), following it while anything scrolls.
  const panelStyle = usePopoverStyle(open, btnRef, panelRef);
  const placed = panelStyle.visibility !== "hidden";

  // The panel sits at the end of <body>, out of Tab's way: the keyboard is taken
  // to it on opening and back to the field on closing.
  const byKeyboard = useRef(false);
  const options = () => [...(panelRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
  function openAt(keyboard: boolean) {
    byKeyboard.current = keyboard;
    setOpen(true);
  }
  function close() {
    btnRef.current?.focus({ preventScroll: true });
    setOpen(false);
  }
  useEffect(() => {
    if (!open || !placed || !byKeyboard.current) return;
    byKeyboard.current = false;
    const all = options();
    (all.find((o) => o.getAttribute("aria-selected") === "true") ?? all[0])?.focus();
  }, [open, placed]);

  function onPanelKey(e: ReactKeyboardEvent) {
    // Tab goes on from the field, and a dialog around it still keeps it inside.
    if (e.key === "Tab") return close();
    e.stopPropagation();
    if (e.key === "Escape") return close();
    const all = options();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to =
      e.key === "ArrowDown" ? Math.min(at + 1, all.length - 1)
      : e.key === "ArrowUp" ? Math.max(at - 1, 0)
      : e.key === "Home" ? 0
      : e.key === "End" ? all.length - 1
      : -1;
    if (to < 0) return;
    e.preventDefault();
    all[to]?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        !btnRef.current?.contains(e.target as Node) &&
        !panelRef.current?.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (panelRef.current?.contains(document.activeElement)) btnRef.current?.focus({ preventScroll: true });
      setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const button = (
    <button
      ref={btnRef}
      id={id}
      type="button"
      // A press of Enter or Space arrives as a click without a mouse (detail 0).
      onClick={(e) => (open ? setOpen(false) : openAt(e.detail === 0))}
      onKeyDown={(e) => {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        if (!open) return openAt(true);
        options()[0]?.focus();
      }}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? listId : undefined}
      data-open={open ? "true" : undefined}
      data-invalid={error ? "true" : undefined}
      className="field-box flex items-center justify-between gap-8 pe-12 text-start"
    >
      {trigger(open)}
      <ChevronDown className={`size-[16px] shrink-0 text-steel transition-transform ${open ? "rotate-180" : ""}`} />
    </button>
  );
  return (
    <>
      {label ? (
        <FloatField label={label} htmlFor={id} filled={filled || open} invalid={!!error}>
          {button}
        </FloatField>
      ) : (
        button
      )}
      {open &&
        createPortal(
          <div
            ref={panelRef}
            style={panelStyle}
            onKeyDown={onPanelKey}
            className="no-scrollbar z-[60] overflow-y-auto rounded-[12px] border border-fog bg-pure-white p-4 shadow-lg animate-scale-in"
          >
            {children(close, listId)}
          </div>,
          document.body,
        )}
    </>
  );
}

export type AnchorRect = { top: number; left: number; right: number; bottom: number; width: number; height: number };

/**
 * An element's box in the coordinates a `position: fixed` element under
 * <body> uses. The app runs at `zoom: 0.9` (index.css), so fixed offsets are
 * multiplied by 0.9 on screen while getBoundingClientRect reports real screen
 * pixels; without dividing by the zoom every popup drifts off its field.
 */
export function anchorRect(el: Element): AnchorRect {
  const z = pageZoom();
  const b = el.getBoundingClientRect();
  return { top: b.top / z, left: b.left / z, right: b.right / z, bottom: b.bottom / z, width: b.width / z, height: b.height / z };
}

/**
 * Where a popup panel goes: under its trigger, flipped above it when it won't
 * fit below and there is more room above, and always inside the viewport. A
 * panel taller than the room gets that room as max height and scrolls inside.
 * Units are anchorRect's. `side` = which trigger edge the panel lines up with.
 */
export function placePopover(anchor: AnchorRect, contentHeight: number, width: number, side: "left" | "right" = "right") {
  const GAP = 6;
  const EDGE = 8;
  const vp = viewportSize();
  const below = vp.height - anchor.bottom - GAP - EDGE;
  const above = anchor.top - GAP - EDGE;
  const up = contentHeight > below && above > below;
  const room = Math.max(120, up ? above : below);
  const top = up ? anchor.top - GAP - Math.min(contentHeight, room) : anchor.bottom + GAP;
  const w = Math.min(width, vp.width - 2 * EDGE);
  const left = Math.min(Math.max(EDGE, side === "right" ? anchor.right - w : anchor.left), vp.width - w - EDGE);
  return { top, left, width: w, maxHeight: room, up };
}

/**
 * Fixed-position style for a portalled popup panel (see placePopover). Re-placed
 * on scroll, resize and whenever the panel's own content changes size, so it
 * never runs off screen. Hidden until measured.
 */
export function usePopoverStyle(
  open: boolean,
  triggerRef: RefObject<HTMLElement | null>,
  panelRef: RefObject<HTMLElement | null>,
  minWidth = 0,
  side: "left" | "right" = "right",
): CSSProperties {
  const [pos, setPos] = useState<ReturnType<typeof placePopover> | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const t = triggerRef.current;
      const p = panelRef.current;
      if (!t || !p) return;
      const a = anchorRect(t);
      const next = placePopover(a, p.scrollHeight, Math.max(a.width, minWidth), side);
      setPos((cur) =>
        cur && cur.top === next.top && cur.left === next.left && cur.width === next.width && cur.maxHeight === next.maxHeight ? cur : next,
      );
    };
    place();
    const ro = new ResizeObserver(place);
    if (panelRef.current) ro.observe(panelRef.current);
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") popoverEscapes.add(e);
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.addEventListener("keydown", onEscape, true);
    return () => {
      window.removeEventListener("keydown", onEscape, true);
      ro.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, triggerRef, panelRef, minWidth, side]);
  if (!pos) return { position: "fixed", top: 0, left: 0, visibility: "hidden" };
  return {
    position: "fixed",
    top: pos.top,
    left: pos.left,
    width: pos.width,
    maxHeight: pos.maxHeight,
    transformOrigin: pos.up ? "bottom" : "top",
  };
}

/** The viewport in the same zoomed units as anchorRect. */
export function viewportSize() {
  const z = pageZoom();
  return { width: window.innerWidth / z, height: window.innerHeight / z };
}

function pageZoom(): number {
  const z = parseFloat(getComputedStyle(document.documentElement).zoom || "1");
  return Number.isFinite(z) && z > 0 ? z : 1;
}

/* ───────────────────────────── Table ──────────────────────────────── */

export type Column<T> = { header: string; cell: (row: T) => ReactNode; className?: string };

export function Table<T>({
  columns,
  rows,
  onRowClick,
  empty = "لا توجد بيانات",
  keyOf,
  loading = false,
}: {
  columns: Column<T>[];
  rows: T[];
  onRowClick?: (row: T) => void;
  /** Plain text, or an <EmptyState/> for a contextual message + next step. */
  empty?: ReactNode;
  keyOf: (row: T) => string;
  /** First load: the screen-centre logo loader. */
  loading?: boolean;
}) {
  const box = useFit(rows, columns.length);
  if (loading && rows.length === 0) return <Loader />;
  return (
    <div ref={box} className="fit-table scroll-x rounded-cards border border-fog bg-pure-white shadow-subtle-2">
      <table className="w-full border-collapse text-body-sm">
        <thead>
          <tr className="bg-table-head text-start">
            {columns.map((c, i) => (
              <th key={i} className={`whitespace-nowrap px-16 py-12 text-start text-caption font-semibold text-table-head-fg ${c.className ?? ""}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-16 py-32 text-center text-mid-gray">
                {typeof empty === "string" ? <EmptyState title={empty} compact /> : empty}
              </td>
            </tr>
          )}
          {rows.map((row) => (
            <tr
              key={keyOf(row)}
              onClick={() => onRowClick?.(row)}
              tabIndex={onRowClick ? 0 : undefined}
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.target === e.currentTarget) onRowClick?.(row);
              }}
              className={`border-b border-fog last:border-0 ${onRowClick ? "cursor-pointer transition-colors hover:bg-purple-haze focus-visible:-outline-offset-2" : ""}`}
            >
              {columns.map((c, i) => (
                <td key={i} data-label={c.header} className={`px-16 py-12 text-strong ${c.className ?? ""}`}>
                  <div>{c.cell(row)}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Keeps a table whole wherever it stands (.fit-table in index.css). Too wide for
 *  its place, its cells close up; still too wide, each row becomes a card with its
 *  values under each other. Nothing is left past the edge, where no scrollbar
 *  would tell that it is there. */
function useFit(rows: unknown, columns: number) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    let width = -1;
    const fit = () => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      for (const way of ["roomy", "tight", "cards"]) {
        el.dataset.fit = way;
        if (el.scrollWidth <= el.clientWidth + 1) break;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    // A font that arrives late changes the widths too.
    const again = () => {
      width = -1;
      fit();
    };
    document.fonts?.addEventListener("loadingdone", again);
    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener("loadingdone", again);
    };
  }, [rows, columns]);
  return box;
}

/** Page window: ±1 around current, first/last always shown, gaps as "…". */
function pageList(current: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out: (number | "…")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) out.push("…");
  for (let i = start; i <= end; i++) out.push(i);
  if (end < total - 1) out.push("…");
  out.push(total);
  return out;
}

/**
 * The one bar above every table: row count at the start (right), the
 * rows-per-page picker at the end (left). Same place on every page.
 */
export function TableBar({
  total,
  label,
  size,
  onSize,
}: {
  total?: number;
  /** e.g. "عدد الأعضاء" */
  label?: string;
  size: number;
  onSize: (size: number) => void;
}) {
  return (
    <div className="mb-12 flex flex-wrap items-center justify-between gap-12">
      {label && total != null ? (
        <p className="text-body-sm text-mid-gray">
          {label}: <span className="font-numeric font-semibold text-strong">{total.toLocaleString("en-US")}</span>
        </p>
      ) : (
        <span />
      )}
      <PageSize size={size} onSize={onSize} />
    </div>
  );
}

/** Rows-per-page picker. Use it through `TableBar` so it sits in the same spot everywhere. */
export function PageSize({ size, onSize }: { size: number; onSize: (size: number) => void }) {
  return (
    <div className="flex items-center gap-8 text-caption text-mid-gray">
      <span>عرض</span>
      <div className="w-[5.5rem]">
        <Select
          value={String(size)}
          onChange={(v) => onSize(Number(v) || 10)}
          options={["10", "25", "50"].map((r) => ({ value: r, label: r }))}
        />
      </div>
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  onPage,
}: {
  page: number; // zero-indexed
  totalPages: number;
  onPage: (page: number) => void;
}) {
  const current = page + 1; // 1-indexed for display
  const cell =
    "flex size-9 items-center justify-center rounded-buttons text-caption font-numeric transition";
  if (totalPages <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-end gap-12 py-12">
        <div className="flex items-center gap-6">
          {/* RTL: right chevron = previous, left chevron = next. */}
          <button
            type="button"
            onClick={() => onPage(page - 1)}
            disabled={current === 1}
            aria-label="السابق"
            className={`${cell} border border-fog text-mid-gray hover:bg-purple-haze disabled:opacity-40 disabled:hover:bg-transparent`}
          >
            <ChevronRight className="size-[16px]" />
          </button>
          {pageList(current, totalPages).map((p, i) =>
            p === "…" ? (
              <span key={`e${i}`} className="px-4 text-mid-gray">…</span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPage(p - 1)}
                aria-current={p === current ? "page" : undefined}
                className={`${cell} ${
                  p === current
                    ? "bg-aubergine font-semibold text-white"
                    : "border border-fog text-charcoal hover:bg-purple-haze"
                }`}
              >
                {p}
              </button>
            ),
          )}
          <button
            type="button"
            onClick={() => onPage(page + 1)}
            disabled={current === totalPages}
            aria-label="التالي"
            className={`${cell} border border-fog text-mid-gray hover:bg-purple-haze disabled:opacity-40 disabled:hover:bg-transparent`}
          >
            <ChevronLeft className="size-[16px]" />
          </button>
        </div>
    </div>
  );
}

/* ────────────────────────────── Tabs ──────────────────────────────── */

/**
 * The content under <Tabs>: switching tabs slides it in from the side the
 * user moved to (RTL: a later tab comes from the left). Every tabbed form or
 * page wraps its tab content in this, so new tabs get the motion for free.
 */
export function TabPanel({
  tabs,
  active,
  className = "",
  id,
  labelledBy,
  children,
}: {
  tabs: { id: string }[];
  active: string;
  className?: string;
  /** For tablists that wire aria-controls / aria-labelledby themselves. */
  id?: string;
  labelledBy?: string;
  children: ReactNode;
}) {
  const last = useRef<{ id: string; dir: "next" | "back" | null }>({ id: active, dir: null });
  if (last.current.id !== active) {
    const from = tabs.findIndex((t) => t.id === last.current.id);
    const to = tabs.findIndex((t) => t.id === active);
    last.current = { id: active, dir: to >= from ? "next" : "back" };
  }
  const motion = last.current.dir === "next" ? "animate-tab-next" : last.current.dir === "back" ? "animate-tab-back" : "";
  return (
    <div key={active} id={id} role="tabpanel" aria-labelledby={labelledBy} className={`${motion} ${className}`}>
      {children}
    </div>
  );
}

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: string; label: string }[];
  active: string;
  onChange: (id: string) => void;
}) {
  // RTL: the left arrow goes to the next tab.
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const by = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const next = (tabs.findIndex((t) => t.id === active) + by + tabs.length) % tabs.length;
    onChange(tabs[next].id);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };
  return (
    // The base line is an inset shadow, not a border the tabs overlap with
    // -mb-px: that 1px overflow made the scroll container show a tiny
    // vertical scrollbar. Phones: they share the width, on two lines if need be,
    // so none of them is out of sight.
    <div role="tablist" onKeyDown={onKeyDown} className="no-scrollbar flex overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--color-fog)] sm:gap-4">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={active === t.id}
          tabIndex={active === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          className={`border-b-2 px-16 py-10 text-body-sm transition max-sm:min-w-0 max-sm:flex-auto max-sm:px-6 sm:shrink-0 sm:whitespace-nowrap ${
            active === t.id
              ? "border-aubergine font-semibold text-brand"
              : "border-transparent text-mid-gray hover:text-charcoal"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ───────────────────────────── Collapse ───────────────────────────── */

/** Accordion panel that slides open and shut (grid rows 0fr ↔ 1fr).
 *  Children stay mounted until the close finishes, so they slide out
 *  instead of vanishing; once shut they unmount again. */
export function Collapse({
  open,
  id,
  labelledBy,
  className = "",
  children,
}: {
  open: boolean;
  id?: string;
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}) {
  const [keep, setKeep] = useState(open);
  if (open && !keep) setKeep(true);
  return (
    <div
      id={id}
      role="region"
      aria-labelledby={labelledBy}
      aria-hidden={!open}
      inert={!open}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && !open) setKeep(false);
      }}
      className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
      }`}
    >
      <div className="min-h-0 overflow-hidden">{(open || keep) && <div className={className}>{children}</div>}</div>
    </div>
  );
}

/* ──────────────────────────── PageHeader ──────────────────────────── */

/** The one "back" control: a real button that says where it goes
 *  ("رجوع إلى …"). Without `to` it goes back in history. */
export function BackLink({
  to,
  label,
  onClick,
  disabled,
  className = "",
}: {
  to?: string;
  label: string;
  /** A step back inside the page (wizard step, exam screen) instead of a route. */
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const navigate = useNavigate();
  const cls = `inline-flex h-[40px] w-fit max-w-full shrink-0 items-center gap-8 rounded-[10px] border border-carbon/20 bg-pure-white pe-16 ps-6 text-body-sm font-semibold text-strong shadow-subtle-2 hover:border-aubergine/50 hover:bg-purple-haze focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40 disabled:pointer-events-none disabled:opacity-50 ${className}`;
  const body = (
    <>
      {/* RTL: "back" points to the right (the reading start). */}
      <span className="flex size-[28px] shrink-0 items-center justify-center rounded-[8px] bg-aubergine text-white" aria-hidden>
        <ArrowRight className="size-[16px]" />
      </span>
      <span className="truncate">{label === "رجوع" ? "رجوع" : `رجوع إلى ${label}`}</span>
    </>
  );
  return to ? (
    <Link to={to} className={cls}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick ?? (() => navigate(-1))} disabled={disabled} className={cls}>
      {body}
    </button>
  );
}

/** One header pattern for every page: optional back link (breadcrumb),
 *  eyebrow, title, and actions on the far side. No description line under
 *  the title (user rule): explanations live where they are needed. */
export function PageHeader({
  title,
  eyebrow,
  back,
  actions,
}: {
  title: ReactNode;
  eyebrow?: string;
  /** Breadcrumb back link. Without `to` it goes back in history. */
  back?: { to?: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-12">
      {back && <BackLink to={back.to} label={back.label} />}
      <div className="flex flex-wrap items-end justify-between gap-12">
        <div className="flex min-w-0 flex-col gap-4">
          {eyebrow && <span className="text-caption font-semibold text-mid-gray">{eyebrow}</span>}
          <h1 className="text-subheading font-bold text-strong">{title}</h1>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-8">{actions}</div>}
      </div>
    </header>
  );
}

/* ──────────────────────────── SearchInput ─────────────────────────── */

export function SearchInput({
  value,
  onChange,
  placeholder = "بحث",
  label,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-6 ${className}`}>
      <div className="field-box field-search flex items-center gap-8 py-0 pe-10 ps-12">
        <Search className="size-[18px] shrink-0 text-steel" aria-hidden />
        <input
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={label ?? placeholder}
          className="min-w-0 flex-1 bg-transparent py-[10px] leading-6 outline-none placeholder:text-steel [&::-webkit-search-cancel-button]:hidden"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="مسح البحث"
            className="rounded-tags p-4 text-mid-gray transition hover:bg-purple-haze hover:text-strong"
          >
            <X className="size-[14px]" />
          </button>
        )}
      </div>
    </div>
  );
}

/* ──────────────────────────── IconButton ──────────────────────────── */

/** Square icon-only action. `label` is required: it is the screen-reader
 *  name and the hover tooltip. Stops propagation so it works inside rows. */
export function IconButton({
  label,
  onClick,
  tone = "neutral",
  disabled,
  children,
}: {
  label: string;
  onClick?: () => void;
  tone?: "neutral" | "danger";
  disabled?: boolean;
  children: ReactNode;
}) {
  const toneCls =
    tone === "danger"
      ? "text-danger-fg hover:bg-danger-soft"
      : "text-mid-gray hover:bg-purple-haze hover:text-brand";
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-buttons transition disabled:cursor-not-allowed disabled:opacity-40 ${toneCls}`}
    >
      {children}
    </button>
  );
}

/* ───────────────────────────── Checkbox ───────────────────────────── */

export function Checkbox({
  checked,
  onChange,
  children,
  className = "",
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`flex items-center gap-8 rounded-buttons px-8 py-8 text-start text-body-sm text-charcoal transition hover:bg-purple-haze ${className}`}
    >
      <span
        className={`flex size-[18px] shrink-0 items-center justify-center rounded-tags border transition ${
          checked ? "border-aubergine bg-aubergine text-white" : "border-steel bg-pure-white"
        }`}
      >
        {checked && <Check className="size-3" strokeWidth={3} />}
      </span>
      {children}
    </button>
  );
}

/* ────────────────────────────── Switch ────────────────────────────── */

/** On/off toggle for settings that apply immediately (role=switch). */
export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-start justify-between gap-12 rounded-buttons text-start disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="flex min-w-0 flex-col gap-4">
        <span className="text-body-sm font-semibold text-charcoal">{label}</span>
        {description && <span className="text-caption text-mid-gray">{description}</span>}
      </span>
      <span
        aria-hidden
        className={`relative mt-[2px] inline-flex h-[22px] w-[40px] shrink-0 items-center rounded-pills transition-colors duration-150 ${
          checked ? "bg-aubergine" : "bg-field-line"
        }`}
      >
        <span
          className={`absolute top-[3px] size-[16px] rounded-pills bg-white shadow-subtle-2 transition-all duration-150 ${
            checked ? "start-[21px]" : "start-[3px]"
          }`}
        />
      </span>
    </button>
  );
}

/**
 * Compact row switch for tables (on = active, off = suspended). Stops click
 * propagation so it never triggers the row's own navigation. `label` is the
 * accessible action name; `showState` adds a small visible مفعّل/موقوف label.
 */
export function ActiveToggle({
  active,
  busy,
  onToggle,
  label,
  showState = false,
}: {
  active: boolean;
  busy: boolean;
  onToggle: () => void;
  label: string;
  showState?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={label}
      title={label}
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className="flex h-[36px] items-center gap-8 rounded-buttons px-6 disabled:opacity-50"
    >
      <span
        aria-hidden
        className={`relative inline-flex h-[22px] w-[40px] shrink-0 items-center rounded-pills transition-colors duration-150 ${
          active ? "bg-aubergine" : "bg-field-line"
        }`}
      >
        <span
          className={`absolute top-[3px] size-[16px] rounded-pills bg-white shadow-subtle-2 transition-all duration-150 ${
            active ? "start-[21px]" : "start-[3px]"
          }`}
        />
      </span>
      {showState && (
        <span aria-hidden className={`whitespace-nowrap text-caption ${active ? "font-semibold text-charcoal" : "text-mid-gray"}`}>
          {active ? "مفعّل" : "موقوف"}
        </span>
      )}
    </button>
  );
}

/* ─────────────────────── Empty / Error / Skeleton ─────────────────── */

/** Says what is empty, why, and what to do next. */
export function EmptyState({
  title,
  hint,
  action,
  icon: Icon = Inbox,
  compact = false,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
  compact?: boolean;
}) {
  return (
    <div className={`flex flex-col items-center justify-center gap-8 text-center ${compact ? "py-8" : "py-40"}`}>
      <span className="flex size-[48px] items-center justify-center rounded-pills bg-purple-haze text-brand">
        <Icon className="size-[22px]" aria-hidden />
      </span>
      <p className="text-body-sm font-semibold text-strong">{title}</p>
      {hint && <p className="max-w-[26rem] text-caption text-mid-gray">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** A failed load: plain message + retry. Never looks like an empty list. */
export function ErrorState({
  message = "تعذّر تحميل البيانات",
  error,
  onRetry,
}: {
  message?: string;
  error?: unknown;
  onRetry?: () => void;
}) {
  const e = error as { status?: number; detail?: string } | undefined;
  const Icon = e?.status === 0 ? WifiOff : AlertCircle;
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-8 rounded-cards border border-danger-soft bg-pure-white px-24 py-32 text-center">
      <span className="flex size-[48px] items-center justify-center rounded-pills bg-danger-soft text-danger-fg">
        <Icon className="size-[22px]" aria-hidden />
      </span>
      <p className="text-body-sm font-semibold text-strong">{message}</p>
      {e?.detail && <p className="max-w-[28rem] text-caption text-mid-gray">{e.detail}</p>}
      {onRetry && (
        <Button variant="outline" onClick={onRetry} className="mt-4">
          <RefreshCw className="size-[16px]" />
          إعادة المحاولة
        </Button>
      )}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}


/* ──────────────────────────── StatusBadge ─────────────────────────── */

export function StatusBadge({ status }: { status: string }) {
  return status === "active" ? <Badge tone="success">مفعّل</Badge> : <Badge tone="danger">موقوف</Badge>;
}
