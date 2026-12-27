import type { DashboardView } from "@/lib/community/dashboard-hint";

// Server-rendered, no hidden application state and no automatic navigation.
// A manual GET runs all session, permission and visibility checks again.
export function DashboardRetry({ view }: { view: DashboardView }) {
  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <section role="alert" aria-labelledby="dashboard-unavailable">
        <h1 id="dashboard-unavailable" className="text-xl font-bold">This screen couldn’t load</h1>
        <p className="mt-2">Please wait a moment and try again.</p>
        <form action="/dashboard/client" method="get" className="mt-5">
          <input type="hidden" name="view" value={view} />
          <button className="min-h-12 rounded-xl bg-black px-5 py-3 font-semibold text-white" type="submit">
            Try again
          </button>
        </form>
      </section>
    </main>
  );
}
