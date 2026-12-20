/** The six super admin areas: one list feeds the nav, each page heading and old-link redirects. */
export const ADMIN_AREAS = [
  { id: "overview", label: "Overview", line: "Feed and source health across every customer." },
  { id: "customers", label: "Customers", line: "Find a customer, set billing exemption and add-on access, read enquiries." },
  { id: "agencies", label: "Agencies", line: "Agencies, their credit, holds, feeds and overheads." },
  { id: "costs", label: "Costs", line: "What Curatr spends, picture settings and voucher codes." },
  { id: "growth", label: "Growth", line: "Visits and sign-ups on curatr.pro." },
  { id: "tools", label: "Tools", line: "Design system, the reader figures check and archived data." },
] as const;

export type AdminArea = (typeof ADMIN_AREAS)[number]["id"];

/** Where an old /admin?tab= link lands now. Unknown or missing tabs open Overview. */
export function adminAreaForTab(tab: string | undefined): AdminArea {
  if (tab === "health") return "overview";
  return ADMIN_AREAS.find((a) => a.id === tab)?.id ?? "overview";
}

export function adminHead(area: AdminArea) {
  const a = ADMIN_AREAS.find((x) => x.id === area);
  const title = `${a?.label ?? "Admin"} | Curatr admin`;
  const description = a?.line ?? "Curatr super admin.";
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  };
}
