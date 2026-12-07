import { describe, expect, it } from "vitest";
import { adminHome, adminNav, departmentNav } from "@/app/(admin)/admin/nav";
import { superuserNav } from "@/app/(superuser)/superuser/nav";
import { currentPortalLink, PORTAL_ICONS, type PortalGroup } from "./portal-nav";

const hrefs = (groups: PortalGroup[]) => groups.flatMap((g) => g.links.map((l) => l.href));

describe("currentPortalLink", () => {
  const groups: PortalGroup[] = [
    {
      label: "A",
      links: [
        { href: "/admin", label: "Overview", icon: "overview", exact: true },
        { href: "/admin/departments", label: "Departments", icon: "departments", also: ["/admin/teachers"] },
      ],
    },
    {
      label: "B",
      links: [
        { href: "/x", label: "X", icon: "logs" },
        { href: "/x/y", label: "Y", icon: "feedback" },
      ],
    },
  ];

  it("marks an exact link only on its own page", () => {
    expect(currentPortalLink(groups, "/admin")).toBe("/admin");
    expect(currentPortalLink(groups, "/admin/unknown")).toBeNull();
  });

  it("marks a link on pages under it and on its other paths", () => {
    expect(currentPortalLink(groups, "/admin/departments/d1")).toBe("/admin/departments");
    expect(currentPortalLink(groups, "/admin/teachers/t1")).toBe("/admin/departments");
    expect(currentPortalLink(groups, "/admin/departmentsx")).toBeNull();
  });

  it("marks only the most specific of nested links", () => {
    expect(currentPortalLink(groups, "/x/y/z")).toBe("/x/y");
    expect(currentPortalLink(groups, "/x/z")).toBe("/x");
  });
});

describe("departmentNav", () => {
  it("lists a department's six pages, marking Overview only on its own page", () => {
    const groups = [departmentNav("d1"), ...adminNav({ superAdmin: true, departmentCount: 0 })];
    expect(hrefs([groups[0]])).toEqual(["/admin/d/d1", "/admin/d/d1/budget", "/admin/d/d1/models", "/admin/d/d1/teachers", "/admin/d/d1/admins", "/admin/d/d1/changes"]);
    expect(currentPortalLink(groups, "/admin/d/d1")).toBe("/admin/d/d1");
    expect(currentPortalLink(groups, "/admin/d/d1/budget")).toBe("/admin/d/d1/budget");
  });
});

describe("adminNav", () => {
  it("gives super users All departments, marked on that page", () => {
    const groups = adminNav({ superAdmin: true, departmentCount: 0 });
    expect(groups.map((g) => g.label)).toEqual(["DALAA"]);
    expect(hrefs(groups)).toEqual(["/admin/all"]);
    expect(currentPortalLink(groups, "/admin/all")).toBe("/admin/all");
    expect(currentPortalLink(groups, "/admin/d/d1")).toBeNull();
  });

  it("gives an admin of several departments the list of theirs, and an admin of one nothing extra", () => {
    const several = adminNav({ superAdmin: false, departmentCount: 2 });
    expect(hrefs(several)).toEqual(["/admin"]);
    expect(currentPortalLink(several, "/admin")).toBe("/admin");
    expect(currentPortalLink(several, "/admin/d/d1")).toBeNull();
    expect(adminNav({ superAdmin: false, departmentCount: 1 })).toEqual([]);
  });

  it("uses only known icons", () => {
    for (const superAdmin of [true, false]) {
      for (const link of adminNav({ superAdmin, departmentCount: 2 }).flatMap((g) => g.links)) {
        expect(PORTAL_ICONS).toContain(link.icon);
      }
    }
  });
});

describe("adminHome", () => {
  it("sends a super user to All departments, even one who also runs a department", () => {
    expect(adminHome({ superAdmin: true, departmentIds: [] })).toBe("/admin/all");
    expect(adminHome({ superAdmin: true, departmentIds: ["d1"] })).toBe("/admin/all");
  });

  it("sends the admin of one department to it, and gives an admin of several the list", () => {
    expect(adminHome({ superAdmin: false, departmentIds: ["d1"] })).toBe("/admin/d/d1");
    expect(adminHome({ superAdmin: false, departmentIds: ["d1", "d2"] })).toBeNull();
  });
});

describe("superuserNav", () => {
  it("links the DALAA team's pages, with known icons", () => {
    const groups = superuserNav();
    expect(hrefs(groups)).toEqual([
      "/superuser",
      "/superuser/logs",
      "/superuser/feedback",
      "/superuser/models",
      "/superuser/departments",
      "/superuser/people",
      "/superuser/settings",
    ]);
    expect(currentPortalLink(groups, "/superuser")).toBe("/superuser");
    expect(currentPortalLink(groups, "/superuser/logs")).toBe("/superuser/logs");
    expect(currentPortalLink(groups, "/superuser/feedback/abc")).toBe("/superuser/feedback");
    expect(currentPortalLink(groups, "/superuser/people")).toBe("/superuser/people");
    for (const link of groups.flatMap((g) => g.links)) expect(PORTAL_ICONS).toContain(link.icon);
  });
});
