import { Heart, MessageCircle } from "lucide-react";
import { SocialLink } from "@/components/client-experience/social-link";
import { SocialNavigation } from "@/components/client-experience/social-navigation";
import styles from "@/components/client-experience/community.module.css";

export default function LoadingSocialPage() {
  return (
    <div className={styles.shell}>
      <header>
        <SocialLink className={styles.logo} href="/dashboard/client">BVRB3R</SocialLink>
        <SocialLink aria-label="Notifications" href="/dashboard/client?view=notifications"><Heart aria-hidden="true" /></SocialLink>
        <SocialLink aria-label="Messages" href="/dashboard/client?view=inbox"><MessageCircle aria-hidden="true" /></SocialLink>
      </header>
      <main>
        <p role="status" className="mt-4">Loading…</p>
        <div aria-hidden="true" className="mt-4 grid gap-4 motion-safe:animate-pulse">
          <div className="h-12 w-12 rounded-full bg-neutral-200" />
          <div className="h-4 w-3/5 rounded bg-neutral-200" />
          <div className="h-48 rounded-xl bg-neutral-200" />
        </div>
      </main>
      <SocialNavigation />
    </div>
  );
}
