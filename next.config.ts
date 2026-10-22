import type { NextConfig } from "next";

// Cache Components is intentionally off: every page sits behind login and
// shows live stock levels, so there is no static shell worth prerendering.
const nextConfig: NextConfig = {
  // Keep the dev-only Next.js badge away from the sidebar's user menu.
  devIndicators: { position: "bottom-right" },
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
