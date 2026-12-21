import schedules from "./production-schedules.json";

// Only an explicit preview may omit the workers. Unknown environments keep
// the production requirements so a bad configuration cannot drop live jobs.
export const config = process.env.VERCEL_ENV === "preview" ? {} : schedules;
