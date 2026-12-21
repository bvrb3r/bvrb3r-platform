import type { NextConfig } from "next";

if (process.env.VERCEL_GIT_COMMIT_REF === "staging/client-first-20261221") {
  if (process.env.VERCEL_ENV !== "preview") throw Error("Social staging requires a preview deployment");
  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") !== "https://xtgothygxfdiifolfxwa.supabase.co") {
    throw Error("Social staging requires the isolated Supabase URL");
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw Error("Missing isolated staging credentials");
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
