import { useEffect, useMemo, useRef, useState } from "react";
import { permissionOptions } from "@/lib/permissions";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Loader,
  MultiSelect,
  SearchInput,
  type Option,
} from "@/components/ui";
import { Search, UserCog, Users } from "@/components/icons";
import { useAuth } from "@/auth/AuthContext";
import { errorMessage } from "@/lib/api";
import { roleLabel } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import {
  assignUserPermissions,
  assignUserRoles,
  getUser,
  listPermissions,
  listRoles,
  listUsers,
} from "./api";

/** Wizard: pick an account, then assign roles + direct permissions to it.
 *  A tab of the roles page (RolesPage), which carries the page header. */
export function PermissionsTab() {
  const qc = useQueryClient();
  const { hasPermission, refreshMe } = useAuth();
  // Each half is shown (and its list fetched) only with both its read and its
  // assign permission; the tab itself needs read:users (RolesPage).
  const canRoles = hasPermission("read:roles") && hasPermission("associate:users:roles");
  const canPerms = hasPermission("read:permissions") && hasPermission("associate:users:permissions");
  const [q, setQ] = useState("");
  const debouncedQ = useDebounced(q);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [perms, setPerms] = useState<string[]>([]);
  const chosen = useRef<HTMLDivElement>(null);

  /** On a phone the account opens under the whole list, out of sight: go to it. */
  function choose(id: string) {
    setSelectedId(id);
    if (window.matchMedia("(min-width: 1024px)").matches) return;
    // After the card has made room for the account.
    requestAnimationFrame(() => chosen.current?.scrollIntoView({ block: "start" }));
  }

  const usersQ = useQuery({
    queryKey: ["users", { q: debouncedQ, page: 0, size: 8 }],
    queryFn: () => listUsers({ q: debouncedQ, page: 0, size: 8 }),
    placeholderData: keepPreviousData,
  });
  const rolesQ = useQuery({ queryKey: ["roles"], queryFn: listRoles, enabled: canRoles });
  const permsQ = useQuery({ queryKey: ["permissions"], queryFn: listPermissions, enabled: canPerms });
  const detail = useQuery({ queryKey: ["user", selectedId], queryFn: () => getUser(selectedId!), enabled: selectedId != null });

  const roleOptions: Option[] = useMemo(
    () => (rolesQ.data ?? []).map((r) => ({ value: r.id, label: roleLabel(r.name) })),
    [rolesQ.data],
  );
  const permOptions: Option[] = useMemo(() => permissionOptions(permsQ.data ?? []), [permsQ.data]);

  useEffect(() => {
    if (detail.data && rolesQ.data) {
      setRoles(rolesQ.data.filter((r) => detail.data!.roles.includes(r.name)).map((r) => r.id));
    }
    if (detail.data && permsQ.data) {
      setPerms(permsQ.data.filter((p) => detail.data!.direct_permissions.includes(p.code)).map((p) => p.id));
    }
  }, [detail.data, rolesQ.data, permsQ.data]);

  const save = useMutation({
    mutationFn: async () => {
      if (canRoles) await assignUserRoles(selectedId!, roles);
      if (canPerms) await assignUserPermissions(selectedId!, perms);
    },
    onSuccess: () => toast.success("تم تحديث صلاحيات الحساب"),
    onError: (e) => toast.error(errorMessage(e, "تعذّر حفظ صلاحيات الحساب")),
    // Half of it may have gone through before a failure: refresh either way
    // (and the signed-in staff member's own access, which may have changed).
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["user", selectedId] });
      qc.invalidateQueries({ queryKey: ["users"] });
      void refreshMe();
    },
  });
  // Never save from a list that did not load: it would wipe the account's roles.
  const canSave =
    (canRoles || canPerms) &&
    detail.isSuccess &&
    (!canRoles || rolesQ.isSuccess) &&
    (!canPerms || permsQ.isSuccess);

  const users = usersQ.data?.content ?? [];
  const searching = debouncedQ.trim() !== "";

  return (
    <div className="grid grid-cols-1 gap-16 lg:grid-cols-[320px_1fr]">
      {/* Step 1: pick account */}
      <Card className="flex flex-col gap-12">
        <SearchInput value={q} onChange={setQ} placeholder="ابحث بالاسم أو البريد" className="w-full" />
        {usersQ.isLoading ? (
          <Loader />
        ) : usersQ.isError ? (
          <ErrorState message="تعذّر تحميل الحسابات" error={usersQ.error} onRetry={() => usersQ.refetch()} />
        ) : users.length === 0 ? (
          searching ? (
            <EmptyState icon={Search} title="لا توجد نتائج مطابقة" hint="جرّب كلمة أخرى أو امسح البحث." compact />
          ) : (
            <EmptyState icon={Users} title="لا توجد حسابات" hint="تظهر الحسابات هنا بعد إضافتها من صفحة الطلاب." compact />
          )
        ) : (
          <ul className="flex flex-col gap-[2px]">
            {users.map((u) => {
              const active = selectedId === u.id;
              return (
                <li key={u.id}>
                  <button
                    type="button"
                    onClick={() => choose(u.id)}
                    aria-pressed={active}
                    className={`flex min-h-[52px] w-full flex-col justify-center gap-[2px] rounded-buttons px-12 py-8 text-start transition ${
                      active ? "bg-purple-haze" : "hover:bg-purple-haze"
                    }`}
                  >
                    <span className={`truncate text-body-sm ${active ? "font-semibold text-brand" : "font-semibold text-strong"}`}>
                      {u.first_name} {u.second_name}
                    </span>
                    <span className="truncate text-caption text-mid-gray">
                      <bdi dir="ltr">{u.email}</bdi>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Step 2: assign. At least a screen high on a phone, so there is room to scroll to it. */}
      <div ref={chosen} className={`scroll-mt-[72px] lg:min-h-0 ${selectedId == null ? "" : "min-h-[70vh]"}`}>
      <Card>
        {selectedId == null ? (
          <EmptyState
            icon={UserCog}
            title="اختر حساباً من القائمة"
          />
        ) : detail.isLoading ? (
          <Loader />
        ) : detail.isError ? (
          <ErrorState message="تعذّر تحميل بيانات الحساب" error={detail.error} onRetry={() => detail.refetch()} />
        ) : (
          <div className="flex flex-col gap-20">
            <div className="flex flex-col gap-4">
              <h2 className="text-body font-bold text-strong">
                {detail.data?.first_name} {detail.data?.second_name}
              </h2>
              <p className="text-caption text-mid-gray">
                <bdi dir="ltr">{detail.data?.email}</bdi>
              </p>
            </div>
            {!canRoles && !canPerms && (
              <p className="text-caption text-mid-gray">ليست لديك صلاحية تعديل أدوار الحسابات أو صلاحياتها.</p>
            )}
            {canRoles &&
              (rolesQ.isError ? (
                <ErrorState message="تعذّر تحميل الأدوار" error={rolesQ.error} onRetry={() => rolesQ.refetch()} />
              ) : (
                <MultiSelect label="الأدوار" values={roles} onChange={setRoles} options={roleOptions} />
              ))}
            {canPerms &&
              (permsQ.isError ? (
                <ErrorState message="تعذّر تحميل الصلاحيات" error={permsQ.error} onRetry={() => permsQ.refetch()} />
              ) : (
                <MultiSelect label="صلاحيات مباشرة (إضافية)" values={perms} onChange={setPerms} options={permOptions} />
              ))}
            {(canRoles || canPerms) && (
              <div>
                <Button loading={save.isPending} disabled={!canSave} onClick={() => save.mutate()}>
                  حفظ
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>
      </div>
    </div>
  );
}
