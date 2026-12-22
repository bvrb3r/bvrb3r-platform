import { Store } from "lucide-react";
import styles from "./community.module.css";

function Pole() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <rect x="8" y="5" width="8" height="14" rx="1" />
      <path d="M7 3h10M7 21h10M8 12l8-6M8 18l8-6" />
    </svg>
  );
}
export function ProfessionalMark({ kind }: { kind: "barber" | "shop" }) {
  return (
    <span
      className={kind === "barber" ? styles.blue : styles.gold}
      title={kind === "barber" ? "Approved barber" : "Approved shop owner"}
    >
      {kind === "barber" ? <Pole /> : <Store size={21} />}
    </span>
  );
}
