import type { NextConfig } from "next";

// Production must never inherit the local demo owner when auth is unset.
if (process.env.VERCEL_ENV === "production" || process.env.BVRB3R_REQUIRE_PRODUCTION_TRUTH === "true" ||
    process.env.NEXT_PUBLIC_REQUIRE_PRODUCTION_TRUTH === "true") {
  const authMode = process.env.NEXT_PUBLIC_AUTH_MODE ?? "supabase";
  if (authMode !== "supabase" || !process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
      !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()) {
    throw new Error("Production requires Supabase authentication with a configured URL and public key.");
  }
}

const nextConfig: NextConfig = {
  typedRoutes: true,
  webpack(config) {
    if (process.env.VERCEL === "1" || process.env.CI === "true") {
      config.infrastructureLogging = {
        ...config.infrastructureLogging,
        level: "error"
      };
    }
    return config;
  }
};

export default nextConfig;
