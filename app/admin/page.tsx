import type { Metadata } from "next";
import Dashboard from "./Dashboard";
import "./dashboard.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Painel | Miracle Belt" };

// Protected by HTTP Basic Auth in middleware.ts (ADMIN_USER / ADMIN_PASSWORD).
export default function AdminPage() {
  return <Dashboard />;
}
