import {sandboxEnabled} from "@/app/sandbox/finance/access";
import Link from "next/link";
import { ArchitectConsole } from "@/components/operations/architect-console";
import { loadArchitectConsoleInitialData } from "@/app/(platform)/architect/_console-data";

export default async function ArchitectMoneyPage({
  searchParams
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const initialData = await loadArchitectConsoleInitialData();
  const resolved = searchParams ? await searchParams : undefined;
  const section = typeof resolved?.section === "string" ? resolved.section : undefined;

  return <>{sandboxEnabled() && <Link href="/sandbox/finance/architect">Sandbox · Resolution Center</Link>}<ArchitectConsole initialData={initialData} mode="money" focusSection={section} /></>;
}
