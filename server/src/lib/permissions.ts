import type { Role } from "./models.js";

export const PERMISSIONS = [
  "dashboard.view", "finance.view",
  "bookings.view", "bookings.create", "bookings.manage",
  "payments.record", "payments.void",
  "calendar.view", "calendar.block",
  "halls.view", "halls.manage",
  "customers.view", "customers.manage",
  "services.view", "services.manage",
  "gallery.manage", "enquiries.manage",
  "expenses.manage", "reports.view",
  "staff.manage", "settings.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const RECEPTIONIST: Permission[] = [
  "dashboard.view", "bookings.view", "bookings.create", "calendar.view", "halls.view",
  "customers.view", "customers.manage", "services.view", "enquiries.manage",
];
const MANAGER = PERMISSIONS.filter((p) => !["staff.manage", "settings.manage", "payments.void"].includes(p));

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  SUPER_ADMIN: PERMISSIONS,
  MANAGER,
  RECEPTIONIST,
};
export const can = (role: Role, permission: Permission) => ROLE_PERMISSIONS[role].includes(permission);
