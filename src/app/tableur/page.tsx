import type { Metadata } from "next";
import { ClubTableur } from "./tableur-content";

export const metadata: Metadata = { title: "Tableur | DOL ZIKLUB" };

export default function TableurPage() { return <ClubTableur />; }
