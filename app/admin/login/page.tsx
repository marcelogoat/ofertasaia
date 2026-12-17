import type { Metadata } from "next";
import LoginForm from "./LoginForm";
import "../dashboard.css";

export const metadata: Metadata = { title: "Entrar | Painel Miracle Belt" };

export default function LoginPage({ searchParams }: { searchParams: { next?: string } }) {
  // Only allow redirects back into the admin area.
  const next = searchParams.next && /^\/admin(\/[A-Za-z0-9/_-]*)?$/.test(searchParams.next) ? searchParams.next : "/admin";
  return <LoginForm next={next} />;
}
