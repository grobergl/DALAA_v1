import { describe, expect, it } from "vitest";
import { adminNav, departmentNav } from "@/app/(admin)/admin/nav";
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
  it("gives super admins every admin page, in groups", () => {
    const groups = adminNav({ superAdmin: true, departmentCount: 0 });
    expect(groups.map((g) => g.label)).toEqual(["DALAA"]);
    expect(hrefs(groups)).toEqual(["/admin/departments"]);
    expect(currentPortalLink(groups, "/admin/courses")).toBe("/admin/departments");
    expect(currentPortalLink(groups, "/admin/teachers/t1")).toBe("/admin/departments");
  });

  it("gives a department admin only their department, named for how many", () => {
    expect(hrefs(adminNav({ superAdmin: false, departmentCount: 1 }))).toEqual(["/admin/departments"]);
    expect(adminNav({ superAdmin: false, departmentCount: 1 })[0].links[0].label).toBe("Department");
    expect(adminNav({ superAdmin: false, departmentCount: 2 })[0].links[0].label).toBe("Departments");
  });

  it("uses only known icons", () => {
    for (const superAdmin of [true, false]) {
      for (const link of adminNav({ superAdmin, departmentCount: 1 }).flatMap((g) => g.links)) {
        expect(PORTAL_ICONS).toContain(link.icon);
      }
    }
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
