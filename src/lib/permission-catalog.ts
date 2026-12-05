/**
 * Every permission a role can have — the system's features, one small action each.
 * Plain constants only: used by the server (checks), the database (role_permissions.permission)
 * and the browser (Roles page). To add a feature: add one entry here, then check it where it's used.
 *
 * `scoped: true` → when ticked in a role it also gets a branch scope:
 *   - "own"      → the branches picked on each user (Branch-wise)
 *   - "all"      → every branch
 *   - "selected" → the branches picked in the role itself
 * Unscoped permissions are company-wide.
 */
export const PERMISSION_GROUPS = [
  {
    title: "Bookings",
    items: [
      { key: "bookings.create", label: "Create & edit bookings", hint: "New booking, change booking details" },
      { key: "bookings.callList", label: "Call list", hint: "Confirm or cancel new bookings" },
      { key: "bookings.view", label: "View bookings", hint: "Bookings list, booking page and journey", scoped: true },
      { key: "bookings.assign", label: "Assign caregivers", hint: "Assign / reassign / unassign — only employees of these branches", scoped: true },
      { key: "bookings.deliver", label: "Mark delivered", scoped: true },
      { key: "bookings.share", label: "Booking WhatsApp & print", hint: "Send the booking on WhatsApp, print the booking confirmation", scoped: true },
    ],
  },
  {
    title: "Invoices",
    items: [
      { key: "invoices.view", label: "View invoices", scoped: true },
      { key: "invoices.print", label: "Print invoices", hint: "Print / PDF, mark printed", scoped: true },
      { key: "invoices.whatsapp", label: "Invoice WhatsApp", hint: "Send invoices on WhatsApp", scoped: true },
    ],
  },
  {
    title: "Customers",
    items: [
      { key: "customers.view", label: "View customers" },
      { key: "customers.manage", label: "Register & edit customers", hint: "Customers and their patients" },
    ],
  },
  {
    title: "Employees",
    items: [
      { key: "employees.view", label: "View employees", scoped: true },
      { key: "employees.register", label: "Register employees", scoped: true },
      { key: "employees.edit", label: "Edit employees", hint: "Including Active / Inactive", scoped: true },
      { key: "employees.print", label: "Print registration form", scoped: true },
      { key: "employees.leave", label: "Leave", hint: "Record and remove leave", scoped: true },
    ],
  },
  {
    title: "Reports",
    items: [
      { key: "reports.view", label: "Dashboard & reports", hint: "Figures limited to these branches", scoped: true },
      { key: "reports.export", label: "Excel export (download)", scoped: true },
      { key: "reports.drive", label: "Save to Google Drive", scoped: true },
    ],
  },
  {
    title: "Hospitals",
    items: [
      { key: "hospitals.view", label: "View hospitals" },
      { key: "hospitals.create", label: "Register hospitals" },
      { key: "hospitals.edit", label: "Edit hospitals" },
    ],
  },
  {
    title: "Branches",
    items: [
      { key: "branches.view", label: "View branches" },
      { key: "branches.create", label: "Register branches" },
      { key: "branches.edit", label: "Edit branches" },
    ],
  },
  {
    title: "Packages",
    items: [
      { key: "packages.view", label: "View packages" },
      { key: "packages.manage", label: "Create & edit packages" },
    ],
  },
  {
    title: "Administration",
    items: [
      { key: "users.manage", label: "Users", hint: "Add users, reset passwords, unlock, enable / disable" },
      { key: "roles.manage", label: "Roles", hint: "Create, edit, duplicate, enable / disable roles" },
      { key: "settings.manage", label: "Settings", hint: "Company details, Google Drive" },
      { key: "activity.view", label: "Activity log", hint: "Who did what and when — limited to these branches", scoped: true },
    ],
  },
] as const satisfies readonly { title: string; items: readonly { key: string; label: string; hint?: string; scoped?: boolean }[] }[];

type Item = (typeof PERMISSION_GROUPS)[number]["items"][number];
export type Permission = Item["key"];
export type ScopedPermission = Extract<Item, { scoped: true }>["key"];

export const ALL_PERMISSIONS: Permission[] = PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key));
export const SCOPED_PERMISSIONS = new Set<Permission>(
  PERMISSION_GROUPS.flatMap((g) => g.items.filter((i) => "scoped" in i && i.scoped).map((i) => i.key)),
);
export const isScoped = (p: Permission): p is ScopedPermission => SCOPED_PERMISSIONS.has(p);
export const isPermission = (p: string): p is Permission => (ALL_PERMISSIONS as string[]).includes(p);

export const PERMISSION_LABELS = Object.fromEntries(PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => [i.key, `${g.title}: ${i.label}`]))) as Record<
  Permission,
  string
>;

export const SCOPES = ["own", "all", "selected"] as const;
export type ScopeKind = (typeof SCOPES)[number];
export const SCOPE_LABELS: Record<ScopeKind, string> = {
  own: "Branch-wise (user's branches)",
  all: "All branches",
  selected: "Selected branches",
};

/** How a role grants one permission (the Roles page form and the API use this shape). */
export type RoleGrant = { permission: Permission; scope?: ScopeKind | null; branchIds?: number[] };
