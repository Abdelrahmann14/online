import { Moon, Sun } from "@/components/icons";
import { useTheme } from "@/lib/theme";

/** Dark / light switch. Shows the mode it switches TO; styling comes from the
 *  host bar so it matches the icon buttons next to it. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme, toggle } = useTheme();
  const toLight = theme === "dark";
  const label = toLight ? "الوضع الفاتح" : "الوضع الداكن";
  return (
    <button type="button" onClick={toggle} aria-label={label} title={label} className={className}>
      {toLight ? <Sun className="size-[18px]" aria-hidden /> : <Moon className="size-[18px]" aria-hidden />}
    </button>
  );
}
