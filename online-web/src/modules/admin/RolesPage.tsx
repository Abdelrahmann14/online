import { useEffect, useMemo, useState } from "react";
import { actionOrder, isParked, permissionActionLabel, resourceLabel, resourceOrder } from "@/lib/permissions";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Loader,
  Modal,
  PageHeader,
  TabPanel,
  Tabs,
} from "@/components/ui";
import { KeyRound, Pencil, Plus, ShieldCheck, Trash2 } from "@/components/icons";
import { useAuth } from "@/auth/AuthContext";
import { errorMessage } from "@/lib/api";
import { formatNumber, roleLabel } from "@/lib/format";
import { createRole, deleteRole, listPermissions, listRoles, renameRole, setRolePermissions } from "./api";
import { PermissionsTab } from "./PermissionsPage";
import type { Permission, Role } from "./types";

const SYSTEM = new Set(["SUPER_ADMIN", "ADMIN", "ASSISTANT", "STUDENT"]);

type AccessTab = "roles" | "perms";

/** Roles and per-account assignment on one page: a tab each, shown only to
 *  staff holding its read permission. `?tab=perms` opens the second one. */
export function RolesPage() {
  const { hasPermission } = useAuth();
  const [params, setParams] = useSearchParams();
  const [createOpen, setCreateOpen] = useState(false);

  const canRoles = hasPermission("read:roles");
  // Assigning to accounts lists the accounts (read:users) and at least one
  // of the roles / permissions lists.
  const canPerms = hasPermission("read:users") && (hasPermission("read:roles") || hasPermission("read:permissions"));
  const tabs = [
    ...(canRoles ? [{ id: "roles", label: "الأدوار" }] : []),
    ...(canPerms ? [{ id: "perms", label: "إسناد الصلاحيات للحسابات" }] : []),
  ];
  const tab: AccessTab = (params.get("tab") === "perms" && canPerms) || !canRoles ? "perms" : "roles";

  return (
    <div className="flex flex-col gap-24">
      <PageHeader
        title="الأدوار والصلاحيات"
        actions={
          tab === "roles" &&
          hasPermission("create:roles") && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-[16px]" />
              دور جديد
            </Button>
          )
        }
      />

      {tabs.length > 1 && (
        <Tabs
          tabs={tabs}
          active={tab}
          onChange={(id) => setParams(id === "perms" ? { tab: "perms" } : {}, { replace: true })}
        />
      )}
      {tabs.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="ليست لديك صلاحية لعرض هذه الصفحة" />
      ) : (
        <TabPanel tabs={tabs} active={tab}>
          {tab === "roles" ? <RolesTab createOpen={createOpen} setCreateOpen={setCreateOpen} /> : <PermissionsTab />}
        </TabPanel>
      )}
    </div>
  );
}

function RolesTab({ createOpen, setCreateOpen }: { createOpen: boolean; setCreateOpen: (open: boolean) => void }) {
  const qc = useQueryClient();
  const { hasPermission, refreshMe } = useAuth();
  const rolesQ = useQuery({ queryKey: ["roles"], queryFn: listRoles });
  const [editRole, setEditRole] = useState<Role | null>(null);
  const [renaming, setRenaming] = useState<Role | null>(null);
  const [confirmDel, setConfirmDel] = useState<Role | null>(null);

  const canCreate = hasPermission("create:roles");
  // The permissions modal lists every permission: it needs read:permissions.
  const canEditPerms = hasPermission("associate:roles:permissions") && hasPermission("read:permissions");
  const canRename = hasPermission("update:roles");
  const canDelete = hasPermission("delete:roles");

  const del = useMutation({
    mutationFn: (id: string) => deleteRole(id),
    onSuccess: () => {
      toast.success("تم حذف الدور");
      qc.invalidateQueries({ queryKey: ["roles"] });
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["user"] });
      void refreshMe();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حذف الدور")),
  });

  const roles = rolesQ.data ?? [];

  return (
    <>
      {rolesQ.isLoading ? (
        <Loader />
      ) : rolesQ.isError ? (
        <ErrorState message="تعذّر تحميل الأدوار" error={rolesQ.error} onRetry={() => rolesQ.refetch()} />
      ) : roles.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="لا توجد أدوار بعد"
          hint="أنشئ دوراً ثم حدّد صلاحياته، وبعدها أسنده إلى الحسابات."
          action={
            canCreate ? (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="size-[16px]" />
                دور جديد
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-16 sm:grid-cols-2 xl:grid-cols-3">
          {roles.map((role) => {
            const system = SYSTEM.has(role.name);
            return (
              <Card key={role.id} className="flex flex-col gap-16">
                <div className="flex items-start justify-between gap-8">
                  <div className="flex min-w-0 items-start gap-12">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-buttons bg-purple-haze text-brand">
                      <ShieldCheck className="size-[18px]" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-4">
                      <span className="truncate text-body font-bold text-strong">{roleLabel(role.name)}</span>
                      {roleLabel(role.name) !== role.name && (
                        <span className="truncate text-caption text-mid-gray">
                          <bdi dir="ltr">{role.name}</bdi>
                        </span>
                      )}
                    </div>
                  </div>
                  {system && <Badge>نظامي</Badge>}
                </div>

                <p className="text-caption text-mid-gray">
                  عدد الصلاحيات:{" "}
                  <span className="font-numeric font-semibold text-charcoal">{formatNumber(role.permissions.filter((p) => !isParked(p.code)).length)}</span>
                </p>

                {(canEditPerms || ((canDelete || canRename) && !system)) && (
                  <div className="flex items-center justify-between gap-8 border-t border-fog pt-16">
                    {canEditPerms ? (
                      <Button variant="outline" onClick={() => setEditRole(role)}>
                        <KeyRound className="size-[16px]" />
                        الصلاحيات
                      </Button>
                    ) : (
                      <span />
                    )}
                    {!system && (canRename || canDelete) && (
                      <div className="flex items-center gap-4">
                        {canRename && (
                          <IconButton label={`إعادة تسمية الدور ${roleLabel(role.name)}`} onClick={() => setRenaming(role)}>
                            <Pencil className="size-[18px]" />
                          </IconButton>
                        )}
                        {canDelete && (
                          <IconButton label={`حذف الدور ${roleLabel(role.name)}`} tone="danger" onClick={() => setConfirmDel(role)}>
                            <Trash2 className="size-[18px]" />
                          </IconButton>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {editRole && <RolePermissionsModal role={editRole} onClose={() => setEditRole(null)} />}
      <CreateRoleModal open={createOpen} onClose={() => setCreateOpen(false)} />
      {canRename && <RenameRoleModal role={renaming} onClose={() => setRenaming(null)} />}
      <ConfirmDialog
        open={confirmDel != null}
        onClose={() => setConfirmDel(null)}
        onConfirm={() => del.mutateAsync(confirmDel!.id).then(() => undefined)}
        title="حذف الدور"
        message={`حذف الدور «${confirmDel ? roleLabel(confirmDel.name) : ""}»؟ لا يمكن التراجع.`}
        confirmLabel="حذف"
        danger
      />
    </>
  );
}

function CreateRoleModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  useEffect(() => {
    if (open) setName("");
  }, [open]);
  const create = useMutation({
    mutationFn: () => createRole(name.trim()),
    onSuccess: () => {
      toast.success("تم إنشاء الدور");
      qc.invalidateQueries({ queryKey: ["roles"] });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر إنشاء الدور")),
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="دور جديد"
      footer={
        <>
          <Button loading={create.isPending} disabled={!name.trim()} onClick={() => create.mutate()}>
            إنشاء
          </Button>
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
        </>
      }
    >
      <Field label="اسم الدور" value={name} onChange={(e) => setName(e.target.value)} />
    </Modal>
  );
}

function RenameRoleModal({ role, onClose }: { role: Role | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { refreshMe } = useAuth();
  const [name, setName] = useState("");
  useEffect(() => {
    if (role) setName(role.name);
  }, [role]);
  const rename = useMutation({
    mutationFn: () => renameRole(role!.id, name.trim()),
    onSuccess: () => {
      toast.success("تمت إعادة تسمية الدور");
      qc.invalidateQueries({ queryKey: ["roles"] });
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["user"] });
      void refreshMe();
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر إعادة تسمية الدور")),
  });
  const unchanged = !name.trim() || name.trim() === role?.name;
  return (
    <Modal
      open={role != null}
      onClose={onClose}
      title="إعادة تسمية الدور"
      footer={
        <>
          <Button loading={rename.isPending} disabled={unchanged} onClick={() => rename.mutate()}>
            حفظ
          </Button>
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
        </>
      }
    >
      <Field label="اسم الدور" value={name} onChange={(e) => setName(e.target.value)} />
    </Modal>
  );
}

function RolePermissionsModal({ role, onClose }: { role: Role; onClose: () => void }) {
  const qc = useQueryClient();
  const { refreshMe } = useAuth();
  const permsQ = useQuery({ queryKey: ["permissions"], queryFn: listPermissions });
  const [selected, setSelected] = useState<Set<string>>(new Set(role.permissions.map((p) => p.id)));

  const groups = useMemo(() => groupPermissions(permsQ.data ?? []), [permsQ.data]);

  const save = useMutation({
    mutationFn: () => setRolePermissions(role.id, [...selected]),
    onSuccess: () => {
      toast.success("تم حفظ الصلاحيات");
      qc.invalidateQueries({ queryKey: ["roles"] });
      void refreshMe();
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حفظ صلاحيات الدور")),
  });

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={`صلاحيات: ${roleLabel(role.name)}`}
      footer={
        <>
          {/* A list that did not load must never be saved over the role. */}
          <Button loading={save.isPending} disabled={!permsQ.isSuccess} onClick={() => save.mutate()}>
            حفظ
          </Button>
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
        </>
      }
    >
      {permsQ.isLoading ? (
        <Loader />
      ) : permsQ.isError ? (
        <ErrorState message="تعذّر تحميل الصلاحيات" error={permsQ.error} onRetry={() => permsQ.refetch()} />
      ) : groups.length === 0 ? (
        <EmptyState icon={KeyRound} title="لا توجد صلاحيات" compact />
      ) : (
        <div className="flex flex-col gap-20">
          {groups.map((g) => (
            <div key={g.resource} className="flex flex-col gap-8">
              <span className="text-caption font-semibold text-mid-gray">{resourceLabel(g.resource)}</span>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                {g.items.map((p) => (
                  <Checkbox key={p.id} checked={selected.has(p.id)} onChange={() => toggle(p.id)}>
                    {permissionActionLabel(p.code)}
                  </Checkbox>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

type Grouped = { resource: string; items: (Permission & { action: string })[] };

function groupPermissions(perms: Permission[]): Grouped[] {
  const map = new Map<string, (Permission & { action: string })[]>();
  for (const p of perms) {
    if (isParked(p.code)) continue;
    const [action, ...rest] = p.code.split(":");
    const resource = rest.length ? rest.join(":") : action;
    if (!map.has(resource)) map.set(resource, []);
    map.get(resource)!.push({ ...p, action });
  }
  return [...map.entries()]
    .map(([resource, items]) => ({ resource, items: items.sort((a, b) => actionOrder(a.code) - actionOrder(b.code)) }))
    .sort((a, b) => resourceOrder(a.resource) - resourceOrder(b.resource) || a.resource.localeCompare(b.resource));
}
