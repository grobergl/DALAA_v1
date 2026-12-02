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
      // The class list moved under Setup's sub-tabs on 2026-12-02.
      { source: "/courses/:courseId/students", destination: "/courses/:courseId/setup/class-list", permanent: true },
    ];
  },
};

export default nextConfig;
