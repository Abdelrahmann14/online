// Arabic wording for permission codes ("verb:resource"). The codes stay the
// system's keys; people only ever see these labels.

import { TOP_STUDENTS } from "@/config/features";

/** Permissions of a part that is set aside. The screens leave them out, and saving
 *  a role keeps them, so they are as they were when the part comes back. */
export const isParked = (code: string) => !TOP_STUDENTS && code === "update:top:students";

/** What each permission acts on, in the order the admin screens list them. */
const RESOURCES: [string, string][] = [
  ["dashboard", "الإحصائيات"],
  ["grades", "الصفوف والمراحل"],
  ["courses", "الكورسات"],
  ["course:lectures", "محاضرات الكورسات"],
  ["lecture:items", "الفيديوهات والاختبارات"],
  ["exams", "الاختبارات"],
  ["exam:questions", "أسئلة الاختبارات"],
  ["lecture:materials", "ملفات المحاضرات"],
  ["offers", "العروض"],
  ["vouchers", "الأكواد"],
  ["enrollments", "اشتراكات الطلاب"],
  ["users", "الأعضاء"],
  ["users:roles", "أدوار الأعضاء"],
  ["users:permissions", "صلاحيات الأعضاء المباشرة"],
  ["roles", "الأدوار"],
  ["roles:permissions", "صلاحيات الأدوار"],
  ["permissions", "الصلاحيات"],
  ["signup:requests", "طلبات التسجيل"],
  ["signup:settings", "شروط التسجيل"],
  ["signup:fields", "نموذج التسجيل"],
  ["whatsapp", "الواتساب"],
  ["top:students", "الأوائل"],
  ["schedule", "جدول المواعيد"],
  ["centers", "السناتر"],
  ["team", "فريق العمل"],
  ["comments", "أسئلة الطلاب على الفيديوهات"],
];
const RESOURCE_LABEL = new Map(RESOURCES);
const RESOURCE_ORDER = new Map(RESOURCES.map(([k], i) => [k, i]));

const ACTIONS: Record<string, string> = {
  read: "عرض",
  create: "إضافة",
  update: "تعديل",
  delete: "حذف",
  activate: "تفعيل وإيقاف",
  associate: "إسناد",
  reorder: "إعادة ترتيب",
  revoke: "إلغاء",
  void: "إبطال",
  reply: "الرد على",
  approve: "الموافقة على",
};

/** Within a group: view, add, edit, delete, then the special verbs. */
const ACTION_ORDER = Object.keys(ACTIONS);
export const actionOrder = (code: string) => {
  const i = ACTION_ORDER.indexOf(splitPermission(code).action);
  return i < 0 ? ACTION_ORDER.length : i;
};

/** Codes whose plain "verb + resource" reading would sound off. */
const FULL: Record<string, string> = {
  "activate:users": "تفعيل وإيقاف حسابات الأعضاء",
  "associate:users:roles": "إسناد الأدوار للأعضاء",
  "associate:users:permissions": "إعطاء الأعضاء صلاحيات مباشرة",
  "associate:roles:permissions": "تحديد صلاحيات كل دور",
  "create:enrollments": "تفعيل محاضرات للطلاب يدويًا",
  "revoke:enrollments": "إلغاء اشتراكات الطلاب",
  "void:vouchers": "إبطال الأكواد",
  "reorder:lecture:items": "ترتيب الفيديوهات والاختبارات",
  "update:top:students": "إدارة الأوائل في الصفحة الرئيسية",
  "update:schedule": "إدارة جدول المواعيد في الصفحة الرئيسية",
  "update:centers": "إدارة السناتر في الصفحة الرئيسية",
  "create:team": "إضافة أشخاص لفريق العمل",
  "update:team": "تعديل بيانات فريق العمل وترتيبه",
  "delete:team": "حذف أشخاص من فريق العمل",
  "approve:signup:requests": "الموافقة على طلبات التسجيل ورفضها",
  "update:signup:settings": "تشغيل وإيقاف مراجعة الطلبات وتأكيد الأرقام",
  "update:whatsapp": "ربط رقم الواتساب وفصله",
  "read:comments": "عرض أسئلة الطلاب على الفيديوهات",
  "reply:comments": "الرد على أسئلة الطلاب",
};

export function splitPermission(code: string): { action: string; resource: string } {
  const [action, ...rest] = code.split(":");
  return { action, resource: rest.length ? rest.join(":") : action };
}

export const resourceLabel = (resource: string) => RESOURCE_LABEL.get(resource) ?? resource;
export const resourceOrder = (resource: string) => RESOURCE_ORDER.get(resource) ?? RESOURCES.length;

/** Full sentence-like label, e.g. "read:courses" → "عرض الكورسات". */
export function permissionLabel(code: string): string {
  if (FULL[code]) return FULL[code];
  const { action, resource } = splitPermission(code);
  const verb = ACTIONS[action];
  return verb ? `${verb} ${resourceLabel(resource)}` : code;
}

/** Picker options, grouped in screen order, labelled in Arabic. */
export function permissionOptions(perms: { id: string; code: string }[]): { value: string; label: string }[] {
  return perms
    .filter((p) => !isParked(p.code))
    .sort((a, b) => {
      const ra = resourceOrder(splitPermission(a.code).resource);
      const rb = resourceOrder(splitPermission(b.code).resource);
      return ra - rb || actionOrder(a.code) - actionOrder(b.code);
    })
    .map((p) => ({ value: p.id, label: permissionLabel(p.code) }));
}

/** Label under a resource heading: just the verb when that reads clearly. */
export function permissionActionLabel(code: string): string {
  if (FULL[code]) return FULL[code];
  const { action } = splitPermission(code);
  return ACTIONS[action] ?? code;
}
