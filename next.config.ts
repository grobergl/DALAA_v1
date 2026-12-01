import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Runs on any Node server (PM2 + Apache on a BYU box) as well as Vercel — D-007.
  output: "standalone",
  // Uploads go through a server action; room for a 4 MB file (MAX_UPLOAD_BYTES) plus the form.
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  // The Results and Setup tabs' folders were named grading/ and dalaa/ until 2026-11-30;
  // old links, bookmarks and feedback reports still use those addresses.
  async redirects() {
    return [
      { source: "/courses/:courseId/grading/:rest*", destination: "/courses/:courseId/results/:rest*", permanent: true },
      { source: "/courses/:courseId/dalaa", destination: "/courses/:courseId/setup", permanent: true },
    ];
  },
};

export default nextConfig;
