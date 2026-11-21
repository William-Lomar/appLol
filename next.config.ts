import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Everything sits behind the login and is per-user, so pages render per request;
  // OP.GG responses are cached with unstable_cache instead.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
