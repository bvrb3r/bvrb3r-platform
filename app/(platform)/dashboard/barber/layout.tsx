import type {ReactNode} from "react";
import {requireProfessionalAccess} from "@/lib/community/professional-access";

export default async function ProfessionalLayout({children}:{children:ReactNode}){
  await requireProfessionalAccess("barber");
  return children;
}
