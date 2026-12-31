import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  ActiveToggle,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  PageHeader,
  TableBar,
  Pagination,
  SearchInput,
  Select,
  StatusBadge,
  Table,
  type Column,
} from "@/components/ui";
import { Plus, Search, Trash2, Users } from "@/components/icons";
import { useAuth } from "@/auth/AuthContext";
import { errorMessage } from "@/lib/api";
import { formatStamp, roleLabel } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import { DatePicker } from "@/modules/auth/dynamicFields";
import { changeUserStatus, deleteUser, listGrades, listRoles, listUsers, type UserFilters } from "./api";
import type { UserSummary } from "./types";
import { MemberModal } from "./MemberModal";

export function MembersPage() {
  const { user: me, hasPermission } = useAuth();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const debouncedQ = useDebounced(q);
  const [filters, setFilters] = useState<UserFilters>({});
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [modalUser, setModalUser] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState<UserSummary | null>(null);

  const usersQ = useQuery({
    queryKey: ["users", { q: debouncedQ, ...filters, page, size }],
    queryFn: () => listUsers({ q: debouncedQ, ...filters, page, size }),
    placeholderData: keepPreviousData,
  });
  const gradesQ = useQuery({ queryKey: ["grades"], queryFn: () => listGrades(false) });
  // The role filter needs the roles list, which only read:roles may fetch.
  const canReadRoles = hasPermission("read:roles");
  const rolesQ = useQuery({ queryKey: ["roles"], queryFn: listRoles, enabled: canReadRoles });
  const gradeOptions = useMemo(
    () => [{ value: "", label: "كل الصفوف" }, ...(gradesQ.data ?? []).map((g) => ({ value: g.id, label: g.label_ar }))],
    [gradesQ.data],
  );
  const roleOptions = useMemo(
    () => [{ value: "", label: "كل الأدوار" }, ...(rolesQ.data ?? []).map((r) => ({ value: r.name, label: roleLabel(r.name) }))],
    [rolesQ.data],
  );
  function setFilter(k: keyof UserFilters, v: string | null) {
    setFilters((f) => ({ ...f, [k]: v || undefined }));
    setPage(0);
  }
  function clearFilters() {
    setQ("");
    setFilters({});
    setPage(0);
  }
  const { data } = usersQ;

  // Deleting the last row of the last page: step back to the last page left.
  useEffect(() => {
    if (data && page > 0 && page >= data.total_pages) setPage(Math.max(0, data.total_pages - 1));
  }, [data, page]);

  const toggle = useMutation({
    mutationFn: (u: UserSummary) => changeUserStatus(u.id, u.status === "active" ? "inactive" : "active"),
    onSuccess: (d, u) => {
      toast.success(d.status === "active" ? "تم تفعيل الحساب" : "تم إيقاف الحساب");
      qc.invalidateQueries({ queryKey: ["users"] });
      // The member modal reads ["user", id]; keep it in step.
      qc.invalidateQueries({ queryKey: ["user", u.id] });
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر تغيير حالة الحساب")),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteUser(id),
    onSuccess: (_d, id) => {
      toast.success("تم حذف الحساب");
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.removeQueries({ queryKey: ["user", id] });
    },
    // A member with lectures or used codes is refused (409): the server says
    // why (deactivate instead); account protection comes back as 403.
    onError: (e) => toast.error(errorMessage(e, "تعذّر حذف الحساب")),
  });

  const canCreate = hasPermission("create:users");
  const canToggle = hasPermission("activate:users");
  const canDelete = hasPermission("delete:users");
  const filtering = debouncedQ.trim() !== "" || Object.values(filters).some(Boolean);
  // Staff never suspend or delete themselves or the owner account.
  const protectedRow = (u: UserSummary) => u.id === me?.id || u.roles.includes("SUPER_ADMIN");

  const columns: Column<UserSummary>[] = [
    {
      header: "#",
      cell: (u) => <span className="font-numeric font-semibold text-mid-gray">{u.user_no}</span>,
      className: "w-[1%]",
    },
    { header: "الاسم", cell: (u) => <span className="whitespace-nowrap">{u.first_name} {u.second_name}</span> },
    { header: "البريد", cell: (u) => <span dir="ltr" className="text-charcoal">{u.email}</span> },
    { header: "الهاتف", cell: (u) => <span dir="ltr" className="font-numeric">{u.phone ?? "-"}</span> },
    { header: "الصف", cell: (u) => <span className="whitespace-nowrap">{u.grade_label ?? "-"}</span> },
    {
      header: "الأدوار",
      cell: (u) =>
        u.roles.length ? (
          <div className="flex gap-4 whitespace-nowrap">
            {u.roles.map((r) => (
              <Badge key={r} tone="brand">
                {roleLabel(r)}
              </Badge>
            ))}
          </div>
        ) : (
          "-"
        ),
    },
    { header: "الحالة", cell: (u) => <StatusBadge status={u.status} /> },
    {
      header: "تاريخ الإنشاء",
      cell: (u) => <span className="whitespace-nowrap font-numeric">{formatStamp(u.created_at)}</span>,
    },
  ];
  if (canToggle || canDelete) {
    columns.push({
      header: "إجراءات",
      className: "w-[1%]",
      cell: (u) =>
        protectedRow(u) ? null : (
          <div className="flex items-center gap-4">
            {canToggle && (
              <ActiveToggle
                active={u.status === "active"}
                label={u.status === "active" ? "إيقاف الحساب" : "تفعيل الحساب"}
                busy={toggle.isPending && toggle.variables?.id === u.id}
                onToggle={() => toggle.mutate(u)}
              />
            )}
            {canDelete && (
              <IconButton label="حذف الحساب" tone="danger" onClick={() => setConfirmDel(u)}>
                <Trash2 className="size-[16px]" />
              </IconButton>
            )}
          </div>
        ),
    });
  }

  function openMember(id: string | null) {
    setModalUser(id);
    setModalOpen(true);
  }

  const empty = filtering ? (
    <EmptyState
      icon={Search}
      title="لا توجد نتائج مطابقة للبحث"
      hint="جرّب كلمة أخرى أو امسح الفلاتر."
      action={
        <Button variant="outline" onClick={clearFilters}>
          مسح الفلاتر
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={Users}
      title="لا يوجد طلاب بعد"
      action={
        canCreate ? (
          <Button onClick={() => openMember(null)}>
            <Plus className="size-[16px]" />
            إضافة طالب
          </Button>
        ) : undefined
      }
    />
  );

  return (
    <div className="flex flex-col gap-24">
      <PageHeader
        title="الطلاب"
        actions={
          canCreate && (
            <Button onClick={() => openMember(null)}>
              <Plus className="size-[16px]" />
              إضافة طالب
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-end gap-12">
        <SearchInput
          label="بحث"
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(0);
          }}
          placeholder="اسم، بريد، أو هاتف"
          className="w-full sm:w-[18rem]"
        />
        <div className="w-[calc(50%-6px)] sm:w-[10rem]">
          <Select
            label="الحالة"
            value={filters.status ?? null}
            onChange={(v) => setFilter("status", v)}
            options={[
              { value: "", label: "الكل" },
              { value: "active", label: "مفعّل" },
              { value: "inactive", label: "موقوف" },
            ]}
            placeholder="الكل"
          />
        </div>
        <div className="w-[calc(50%-6px)] sm:w-[12rem]">
          <Select label="الصف" value={filters.grade_id ?? null} onChange={(v) => setFilter("grade_id", v)} options={gradeOptions} placeholder="كل الصفوف" />
        </div>
        {canReadRoles && (
          <div className="w-[calc(50%-6px)] sm:w-[10rem]">
            <Select label="الدور" value={filters.role ?? null} onChange={(v) => setFilter("role", v)} options={roleOptions} placeholder="كل الأدوار" />
          </div>
        )}
        <div className="w-[calc(50%-6px)] sm:w-[9rem]">
          <Select
            label="النوع"
            value={filters.gender ?? null}
            onChange={(v) => setFilter("gender", v)}
            options={[
              { value: "", label: "الكل" },
              { value: "male", label: "طالب" },
              { value: "female", label: "طالبة" },
            ]}
            placeholder="الكل"
          />
        </div>
        <div className="w-full sm:w-[15rem]">
          <DatePicker id="members-from" label="تاريخ التسجيل من" value={filters.from ?? ""} onChange={(v) => setFilter("from", v)} invalid={false} />
        </div>
        <div className="w-full sm:w-[15rem]">
          <DatePicker id="members-to" label="حتى تاريخ" value={filters.to ?? ""} onChange={(v) => setFilter("to", v)} invalid={false} />
        </div>
        {filtering && (
          <Button variant="ghost" onClick={clearFilters}>
            مسح الفلاتر
          </Button>
        )}
      </div>

      {usersQ.isError ? (
        <ErrorState message="تعذّر تحميل الطلاب" error={usersQ.error} onRetry={() => usersQ.refetch()} />
      ) : (
        <div>
          <TableBar
            label="عدد الطلاب"
            total={data?.total_elements ?? 0}
            size={size}
            onSize={(s) => {
              setSize(s);
              setPage(0);
            }}
          />
          <Table
            columns={columns}
            rows={data?.content ?? []}
            keyOf={(u) => u.id}
            onRowClick={(u) => openMember(u.id)}
            loading={usersQ.isLoading}
            empty={empty}
          />
          <Pagination page={data?.number ?? 0} totalPages={data?.total_pages ?? 0} onPage={setPage} />
        </div>
      )}

      <MemberModal userId={modalUser} open={modalOpen} onClose={() => setModalOpen(false)} />
      <ConfirmDialog
        open={confirmDel != null}
        onClose={() => setConfirmDel(null)}
        onConfirm={() => del.mutateAsync(confirmDel!.id)}
        title="حذف الحساب نهائياً؟"
        message={`سيُحذف حساب ${confirmDel?.first_name ?? ""} ${confirmDel?.second_name ?? ""} نهائياً ولا يمكن التراجع. لا يمكن حذف طالب لديه محاضرات أو استخدم أكواداً؛ أوقف حسابه بدلاً من ذلك من زر الحالة.`}
        confirmLabel="حذف نهائي"
        danger
      />
    </div>
  );
}
