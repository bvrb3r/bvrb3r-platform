import Link from "next/link";

export function SocialWelcome({ signupEnabled }: { signupEnabled: boolean }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#090a0b] px-6 py-12 text-white">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 28 48" width="28" height="48" fill="none" stroke="currentColor"
            strokeWidth="3" strokeLinecap="round" aria-hidden="true">
            <path d="M6 3h16M6 45h16" />
            <rect x="4" y="9" width="20" height="30" rx="5" />
            <path d="m9 22 10-7m-10 18 10-7" stroke="#c4f24e" strokeWidth="5" />
          </svg>
          <span className="text-3xl font-black tracking-tighter">BVRB3R</span>
        </div>
        <h1 className="mt-10 text-balance text-5xl font-semibold leading-[1.04] tracking-tight">
          Come for the cut. <span className="text-[#c4f24e]">Stay for the culture.</span>
        </h1>
        <p className="mt-5 text-pretty text-lg leading-7 text-white/75">
          Share a fresh cut, find your next look and follow the people behind it.
        </p>
        <div className="mt-10 grid gap-3 text-center font-semibold">
          {signupEnabled && (
            <Link className="rounded-2xl bg-[#c4f24e] px-4 py-4 text-black" href="/signup">
              Create account
            </Link>
          )}
          <Link className="rounded-2xl border border-white/25 px-4 py-4" href="/login">Log in</Link>
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-x-6 text-sm text-white/70">
          <Link className="py-3" href="/discover?entry=guest">Browse as guest</Link>
          <Link className="py-3" href="/booking/new">Book a cut</Link>
        </div>
      </div>
    </main>
  );
}
