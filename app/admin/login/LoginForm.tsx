"use client";

import { useState } from "react";

export default function LoginForm({ next }: { next: string }) {
  const [user, setUser] = useState("admin");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await fetch("/api/auth/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user, password }),
      });
      if (r.ok) {
        window.location.replace(next);
        return;
      }
      const d = await r.json().catch(() => ({}));
      setError(d.error || "Não foi possível entrar.");
    } catch {
      setError("Sem conexão com o servidor.");
    }
    setBusy(false);
  }

  return (
    <div className="adm adm-login">
      <form className="adm-login__card" onSubmit={submit}>
        <div className="adm-brand">
          <span className="adm-logo">B</span>
          <div>
            <strong>Miracle Belt</strong>
            <small>Painel de vendas</small>
          </div>
        </div>
        <h1>Entrar no painel</h1>

        <label className="adm-field">
          <span>Usuário</span>
          <input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" autoCapitalize="none" required />
        </label>
        <label className="adm-field">
          <span>Senha</span>
          <div className="adm-pass">
            <input
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              autoFocus
              required
            />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Esconder senha" : "Mostrar senha"}>
              {show ? "Ocultar" : "Mostrar"}
            </button>
          </div>
        </label>

        {error && <p className="adm-login__err">{error}</p>}

        <button className="adm-btn adm-login__btn" disabled={busy}>
          {busy ? "Entrando…" : "Entrar"}
        </button>
        <p className="adm-muted adm-login__hint">Você fica conectado neste aparelho por 7 dias.</p>
      </form>
    </div>
  );
}
