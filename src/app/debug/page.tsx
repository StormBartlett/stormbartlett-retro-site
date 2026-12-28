import type { Metadata } from "next";
import Home from "../page";
import { DebugApps } from "../PortfolioApps";

export const metadata: Metadata = { title: "Debug", robots: { index: false, follow: false } };

/** The site, with the experiments on its desktop (`debugApps`). */
export default function DebugPage() { return <DebugApps><Home/></DebugApps>; }
