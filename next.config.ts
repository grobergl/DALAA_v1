import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Runs on any Node server (PM2 + Apache on a BYU box) as well as Vercel — D-007.
  output: "standalone",
  // Uploads go through a server action; room for a 4 MB file (MAX_UPLOAD_BYTES) plus the form.
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  // Old addresses still in links, bookmarks and feedback reports: the Results and Setup
  // tabs' folders were grading/ and dalaa/ until 2026-11-30.
  async redirects() {
    return [
      { source: "/courses/:courseId/grading/:rest*", destination: "/courses/:courseId/results/:rest*", permanent: true },
      { source: "/courses/:courseId/dalaa", destination: "/courses/:courseId/setup", permanent: true },
      // The class list moved under Setup on 2026-12-02, then went away on 2026-12-03: it now
      // syncs quietly on a teacher's launch, and Results has "Refresh from Canvas".
      { source: "/courses/:courseId/students", destination: "/courses/:courseId/results", permanent: true },
      { source: "/courses/:courseId/setup/class-list", destination: "/courses/:courseId/results", permanent: true },
      // The DALAA team's pages moved to the superuser portal on 2026-12-07 (D-057). Anyone
      // who isn't a super user gets the same 404 there as they got here.
      { source: "/admin/team", destination: "/superuser/people", permanent: true },
      { source: "/admin/settings", destination: "/superuser/settings", permanent: true },
      { source: "/admin/models", destination: "/superuser/models", permanent: true },
      { source: "/admin/usage.csv", destination: "/superuser/logs/usage.csv", permanent: true },
      { source: "/settings/feedback/:rest*", destination: "/superuser/feedback/:rest*", permanent: true },
      // The admin portal is by department since 2026-12-07 (D-057): /admin sends each person
      // to theirs (a super user to All departments, keeping a search). A teacher's own page
      // (credit, pause) is the superuser portal's.
      { source: "/admin/departments", destination: "/admin", permanent: true },
      { source: "/admin/departments/:departmentId/:rest*", destination: "/admin/d/:departmentId/:rest*", permanent: true },
      { source: "/admin/courses", destination: "/admin", permanent: true },
      { source: "/admin/teachers", destination: "/admin", permanent: true },
      { source: "/admin/teachers/:userId", destination: "/superuser/teachers/:userId", permanent: true },
    ];
  },
};

export default nextConfig;
