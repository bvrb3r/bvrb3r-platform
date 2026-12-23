import styles from "@/components/client-experience/community.module.css";

export default function LoadingSocialPage() {
  return (
    <div className={styles.shell}>
      <header aria-hidden="true"><span className={styles.logo}>BVRB3R</span></header>
      <main>
        <p role="status" className="mt-4">Loading…</p>
        <div aria-hidden="true" className="mt-4 grid gap-4 motion-safe:animate-pulse">
          <div className="h-12 w-12 rounded-full bg-neutral-200" />
          <div className="h-4 w-3/5 rounded bg-neutral-200" />
          <div className="h-48 rounded-xl bg-neutral-200" />
        </div>
      </main>
    </div>
  );
}
