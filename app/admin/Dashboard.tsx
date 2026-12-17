"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

// ---------- Types (mirror /api/admin/*) ----------
type Status = "paid" | "pending" | "expired" | "failed";
type Customer = {
  name: string;
  email: string;
  phone: string;
  cpf: string;
  address: { street: string; number: string; complement?: string; district?: string; city: string; state: string; zip: string };
  items: { sku: string; name: string; qty: number; size: string; color: string; priceCents: number }[];
  shipping: { key: string; name: string; priceCents: number };
};
type Order = {
  id: string;
  orderId: string;
  status: Status;
  rawStatus: string;
  amountCents: number;
  createdAt: number;
  paidAt: number | null;
  expiresAt: number | null;
  copiedAt: number | null;
  copyCount: number;
  purchaseSent: boolean;
  tracking: string | null;
  customer: Customer | null;
  utm: Record<string, string> | null;
  ip: string | null;
};
type Overview = {
  range: Range;
  since: number;
  now: number;
  hourly: boolean;
  kpis: {
    revenueCents: number;
    paid: number;
    generated: number;
    pending: number;
    expired: number;
    copied: number;
    copiedNotPaid: number;
    avgTicketCents: number;
  };
  series: { start: number; revenueCents: number; paid: number; generated: number }[];
  orders: Order[];
};
type LiveSession = {
  sid: string;
  page: string;
  section: string;
  device: string;
  source: string | null;
  firstSeen: number;
  lastSeen: number;
  sectionSince: number;
};
type Live = {
  now: number;
  total: number;
  mobile: number;
  checkout: number;
  bySection: { section: string; count: number }[];
  sessions: LiveSession[];
};
type Shipment = {
  id: string;
  code: string;
  orderId: string;
  name: string;
  destination: string;
  shippingKey: string;
  shippingName: string;
  paidAt: number;
  estimatedAt: number;
  delivered: boolean;
  outForDelivery: boolean;
  delayed: boolean;
  late: boolean;
  stage: number;
  totalStages: number;
  currentTitle: string;
  currentDetail: string;
  currentAt: number;
};
type Shipments = {
  now: number;
  kpis: { total: number; transit: number; outForDelivery: number; delayed: number; delivered: number; late: number };
  shipments: Shipment[];
};
type DeliveryOrder = {
  id: string;
  orderId: string;
  createdAt: number;
  amountCents: number;
  shippingKey: string;
  shippingName: string;
  customer: { name: string; email: string; phone: string; cpf: string; address: Customer["address"]; items: Customer["items"] };
  delivery: { receiver: string; houseNumber: string; time: string; code: string; installments: number };
  utm: Record<string, string> | null;
};
type Delivery = { now: number; count: number; totalCents: number; orders: DeliveryOrder[] };
type Range = "today" | "7d" | "30d" | "90d";
type Tab = "overview" | "sales" | "shipments" | "delivery" | "live" | "security";
type BlockedIp = { ip: string; at: number; note: string };

// ---------- Formatting ----------
const TZ = "America/Sao_Paulo";
const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const int = (n: number) => n.toLocaleString("pt-BR");
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—");
const dateTime = (ms: number) =>
  new Date(ms).toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const time = (ms: number) => new Date(ms).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayLabel = (ms: number) => new Date(ms).toLocaleDateString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" });
const hourLabel = (ms: number) => `${new Date(ms).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit" })}h`;
const ago = (ms: number, now: number) => {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}min`;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
};
const phoneFmt = (d: string) =>
  d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d;
const cpfFmt = (d: string) => (d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d);
const zipFmt = (d: string) => (d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : d);
const shortId = (id: string) => "#" + id.replace(/-/g, "").slice(0, 8).toUpperCase();

const STATUS: Record<Status, { label: string; cls: string }> = {
  paid: { label: "Pago", cls: "st-paid" },
  pending: { label: "Aguardando", cls: "st-pending" },
  expired: { label: "Expirado", cls: "st-expired" },
  failed: { label: "Cancelado", cls: "st-failed" },
};
const RANGE_LABEL: Record<Range, string> = { today: "Hoje", "7d": "7 dias", "30d": "30 dias", "90d": "90 dias" };

function useJson<T>(url: string | null, everyMs: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (r.status === 401) {
        window.location.href = "/admin/login";
        return;
      }
      if (!r.ok) throw new Error(`Erro ${r.status}`);
      setData(await r.json());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao carregar");
    } finally {
      setLoading(false);
    }
  }, [url]);
  useEffect(() => {
    load();
    if (!url) return;
    const t = setInterval(() => !document.hidden && load(), everyMs);
    return () => clearInterval(t);
  }, [load, everyMs, url]);
  return { data, error, loading, reload: load };
}

// ---------- Root ----------
export default function Dashboard() {
  const [tab, setTab] = useState<Tab>("overview");
  const [range, setRange] = useState<Range>("7d");
  // Polling kept modest to save Redis commands: live every 10s only while its tab is open.
  const overview = useJson<Overview>(`/api/admin/overview?range=${range}`, 60_000);
  const live = useJson<Live>("/api/admin/live", tab === "live" ? 10_000 : 60_000);
  const shipments = useJson<Shipments>("/api/admin/shipments", 60_000);
  const delivery = useJson<Delivery>("/api/admin/delivery", 60_000);
  const [selected, setSelected] = useState<Order | null>(null);

  useEffect(() => {
    try {
      const t = localStorage.getItem("adm_tab") as Tab | null;
      if (t === "overview" || t === "sales" || t === "shipments" || t === "delivery" || t === "live" || t === "security") setTab(t);
      const r = localStorage.getItem("adm_range") as Range | null;
      if (r && r in RANGE_LABEL) setRange(r);
    } catch {}
  }, []);
  const logout = async () => {
    await fetch("/api/auth/admin", { method: "DELETE" }).catch(() => {});
    window.location.href = "/admin/login";
  };
  const pickTab = (t: Tab) => {
    setTab(t);
    try {
      localStorage.setItem("adm_tab", t);
    } catch {}
  };
  const pickRange = (r: Range) => {
    setRange(r);
    try {
      localStorage.setItem("adm_range", r);
    } catch {}
  };

  return (
    <div className="adm">
      <header className="adm-top">
        <div className="adm-brand">
          <span className="adm-logo">B</span>
          <div>
            <strong>Miracle Belt</strong>
            <small>Painel de vendas</small>
          </div>
        </div>
        <div className="adm-top__right">
        <nav className="adm-tabs" role="tablist">
          <button role="tab" aria-selected={tab === "overview"} className={tab === "overview" ? "on" : ""} onClick={() => pickTab("overview")}>
            Visão geral
          </button>
          <button role="tab" aria-selected={tab === "sales"} className={tab === "sales" ? "on" : ""} onClick={() => pickTab("sales")}>
            Vendas
            {overview.data && overview.data.kpis.pending > 0 && <span className="adm-count">{overview.data.kpis.pending}</span>}
          </button>
          <button role="tab" aria-selected={tab === "shipments"} className={tab === "shipments" ? "on" : ""} onClick={() => pickTab("shipments")}>
            Entregas
            {shipments.data && shipments.data.kpis.outForDelivery > 0 && <span className="adm-count">{shipments.data.kpis.outForDelivery}</span>}
          </button>
          <button role="tab" aria-selected={tab === "delivery"} className={tab === "delivery" ? "on" : ""} onClick={() => pickTab("delivery")}>
            Na entrega
            {delivery.data && delivery.data.count > 0 && <span className="adm-count">{delivery.data.count}</span>}
          </button>
          <button role="tab" aria-selected={tab === "live"} className={tab === "live" ? "on" : ""} onClick={() => pickTab("live")}>
            <span className="adm-pulse" aria-hidden /> Ao vivo
            <span className="adm-count adm-count--live">{live.data ? live.data.total : "·"}</span>
          </button>
          <button role="tab" aria-selected={tab === "security"} className={tab === "security" ? "on" : ""} onClick={() => pickTab("security")}>
            Segurança
          </button>
        </nav>
        <button className="adm-logout" onClick={logout}>
          Sair
        </button>
        </div>
      </header>

      <main className="adm-main">
        {tab !== "live" && tab !== "shipments" && tab !== "security" && (
          <div className="adm-toolbar">
            <div className="adm-seg" role="group" aria-label="Período">
              {(Object.keys(RANGE_LABEL) as Range[]).map((r) => (
                <button key={r} className={range === r ? "on" : ""} onClick={() => pickRange(r)}>
                  {RANGE_LABEL[r]}
                </button>
              ))}
            </div>
            <span className="adm-refresh">
              {overview.loading ? "Atualizando…" : overview.error ? <span className="adm-err">{overview.error}</span> : "Atualiza sozinho a cada 1 min"}
            </span>
          </div>
        )}

        {tab === "overview" && <OverviewTab data={overview.data} onOpen={setSelected} goSales={() => pickTab("sales")} />}
        {tab === "sales" && <SalesTab data={overview.data} onOpen={setSelected} />}
        {tab === "shipments" && <ShipmentsTab data={shipments.data} error={shipments.error} onOpen={setSelected} orders={overview.data?.orders ?? []} />}
        {tab === "delivery" && <DeliveryTab data={delivery.data} error={delivery.error} />}
        {tab === "live" && <LiveTab data={live.data} error={live.error} />}
        {tab === "security" && <SecurityTab orders={overview.data?.orders ?? []} />}
      </main>

      {selected && <OrderDrawer order={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

// ---------- Overview ----------
function OverviewTab({ data, onOpen, goSales }: { data: Overview | null; onOpen: (o: Order) => void; goSales: () => void }) {
  if (!data) return <Skeleton />;
  const k = data.kpis;
  const funnel = [
    { label: "Pix gerados", value: k.generated, hint: "chegaram ao pagamento" },
    { label: "Copiaram o Pix", value: k.copied, hint: "apertaram Copiar" },
    { label: "Pagaram", value: k.paid, hint: "pagamento confirmado" },
  ];
  const top = Math.max(1, ...funnel.map((f) => f.value));
  const recent = data.orders.slice(0, 6);

  return (
    <>
      <section className="adm-kpis">
        <Kpi label="Faturamento" value={brl(k.revenueCents)} sub={`${int(k.paid)} ${k.paid === 1 ? "venda paga" : "vendas pagas"}`} accent />
        <Kpi label="Pix gerados" value={int(k.generated)} sub={`${int(k.pending)} aguardando`} />
        <Kpi label="Conversão do Pix" value={pct(k.paid, k.generated)} sub="pagos ÷ gerados" />
        <Kpi label="Ticket médio" value={k.paid ? brl(k.avgTicketCents) : "—"} sub="por venda paga" />
        <Kpi label="Copiaram e não pagaram" value={int(k.copiedNotPaid)} sub="leads para recuperar" warn={k.copiedNotPaid > 0} />
        <Kpi label="Expirados" value={int(k.expired)} sub="Pix gerados e não pagos a tempo" />
      </section>

      <section className="adm-grid">
        <div className="adm-card adm-card--chart">
          <div className="adm-card__head">
            <h2>Faturamento {data.hourly ? "por hora" : "por dia"}</h2>
            <span className="adm-muted">Vendas pagas · {RANGE_LABEL[data.range]}</span>
          </div>
          <RevenueChart series={data.series} hourly={data.hourly} />
        </div>

        <div className="adm-card">
          <div className="adm-card__head">
            <h2>Funil do período</h2>
          </div>
          <ol className="adm-funnel">
            {funnel.map((f, i) => (
              <li key={f.label}>
                <div className="adm-funnel__row">
                  <span>{f.label}</span>
                  <strong>{int(f.value)}</strong>
                </div>
                <div className="adm-bar" title={`${f.label}: ${int(f.value)}`}>
                  <span style={{ width: `${(f.value / top) * 100}%` }} />
                </div>
                <small className="adm-muted">
                  {f.hint}
                  {i > 0 && funnel[i - 1].value > 0 && f.value <= funnel[i - 1].value && ` · ${pct(f.value, funnel[i - 1].value)} da etapa anterior`}
                </small>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="adm-card">
        <div className="adm-card__head">
          <h2>Últimos pedidos</h2>
          <button className="adm-link" onClick={goSales}>
            Ver todos →
          </button>
        </div>
        {recent.length ? <OrdersTable orders={recent} onOpen={onOpen} compact /> : <Empty text="Nenhum Pix gerado neste período ainda." />}
      </section>
    </>
  );
}

function Kpi({ label, value, sub, accent, warn }: { label: string; value: string; sub?: string; accent?: boolean; warn?: boolean }) {
  return (
    <div className={`adm-kpi${accent ? " adm-kpi--accent" : ""}${warn ? " adm-kpi--warn" : ""}`}>
      <span className="adm-kpi__label">{label}</span>
      <strong className="adm-kpi__value">{value}</strong>
      {sub && <span className="adm-kpi__sub">{sub}</span>}
    </div>
  );
}

function RevenueChart({ series, hourly }: { series: Overview["series"]; hourly: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...series.map((s) => s.revenueCents), 0);
  const nice = niceMax(max);
  const label = hourly ? hourLabel : dayLabel;
  const every = Math.ceil(series.length / 7);
  if (max === 0) {
    return (
      <div className="adm-chart adm-chart--empty">
        <span>Sem vendas pagas neste período.</span>
      </div>
    );
  }
  const h = hover != null ? series[hover] : null;
  return (
    <div className="adm-chart" onMouseLeave={() => setHover(null)}>
      <div className="adm-chart__grid" aria-hidden>
        <span data-v={brl(nice)} />
        <span data-v={brl(nice / 2)} />
        <span data-v="R$ 0" />
      </div>
      <div className="adm-chart__bars" role="img" aria-label="Faturamento por período">
        {series.map((s, i) => (
          <button
            key={s.start}
            className={`adm-chart__col${hover === i ? " on" : ""}`}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onClick={() => setHover(i)}
            aria-label={`${label(s.start)}: ${brl(s.revenueCents)}, ${s.paid} vendas`}
          >
            <span className="adm-chart__bar" style={{ height: `${(s.revenueCents / nice) * 100}%` }} />
          </button>
        ))}
      </div>
      <div className="adm-chart__x" aria-hidden>
        {series.map((s, i) => (
          <span key={s.start}>{i % every === 0 ? label(s.start) : ""}</span>
        ))}
      </div>
      {h && hover != null && (
        <div className="adm-tip" style={{ left: `${((hover + 0.5) / series.length) * 100}%` }}>
          <strong>{label(h.start)}</strong>
          <span>{brl(h.revenueCents)}</span>
          <small>
            {h.paid} {h.paid === 1 ? "venda" : "vendas"} · {h.generated} Pix gerados
          </small>
        </div>
      )}
    </div>
  );
}
function niceMax(v: number) {
  if (v <= 0) return 100;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

// ---------- Sales ----------
function SalesTab({ data, onOpen }: { data: Overview | null; onOpen: (o: Order) => void }) {
  const [filter, setFilter] = useState<"all" | Status | "copied">("all");
  const [q, setQ] = useState("");
  const orders = useMemo(() => data?.orders ?? [], [data]);
  const counts = useMemo(
    () => ({
      all: orders.length,
      paid: orders.filter((o) => o.status === "paid").length,
      pending: orders.filter((o) => o.status === "pending").length,
      expired: orders.filter((o) => o.status === "expired" || o.status === "failed").length,
      copied: orders.filter((o) => o.copiedAt && o.status !== "paid").length,
    }),
    [orders]
  );
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter === "copied" && !(o.copiedAt && o.status !== "paid")) return false;
      if (filter === "expired" && !(o.status === "expired" || o.status === "failed")) return false;
      if ((filter === "paid" || filter === "pending") && o.status !== filter) return false;
      if (!term) return true;
      const c = o.customer;
      return [shortId(o.id), c?.name, c?.email, c?.phone, c?.cpf, c?.address.city].some((v) => v && v.toLowerCase().includes(term));
    });
  }, [orders, filter, q]);

  if (!data) return <Skeleton />;
  const chips: [typeof filter, string, number][] = [
    ["all", "Todos", counts.all],
    ["paid", "Pagos", counts.paid],
    ["pending", "Aguardando", counts.pending],
    ["expired", "Expirados", counts.expired],
    ["copied", "Copiaram e não pagaram", counts.copied],
  ];
  return (
    <section className="adm-card">
      <div className="adm-filters">
        <div className="adm-chips">
          {chips.map(([key, label, n]) => (
            <button key={key} className={filter === key ? "on" : ""} onClick={() => setFilter(key)}>
              {label} <span>{n}</span>
            </button>
          ))}
        </div>
        <input className="adm-search" placeholder="Buscar nome, e-mail, telefone, pedido…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {list.length ? <OrdersTable orders={list} onOpen={onOpen} /> : <Empty text="Nenhum pedido encontrado." />}
    </section>
  );
}

function OrdersTable({ orders, onOpen, compact }: { orders: Order[]; onOpen: (o: Order) => void; compact?: boolean }) {
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <thead>
          <tr>
            <th>Data</th>
            <th>Pedido</th>
            <th>Cliente</th>
            {!compact && <th>Itens</th>}
            <th className="num">Valor</th>
            <th>Status</th>
            <th>Copiou o Pix?</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id} onClick={() => onOpen(o)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onOpen(o)}>
              <td data-l="Data">{dateTime(o.createdAt)}</td>
              <td data-l="Pedido" className="mono">
                {shortId(o.id)}
              </td>
              <td data-l="Cliente">
                <div className="adm-cust">
                  <strong>{o.customer?.name || "—"}</strong>
                  <small>{o.customer ? `${o.customer.address.city}/${o.customer.address.state}` : ""}</small>
                </div>
              </td>
              {!compact && (
                <td data-l="Itens">
                  {o.customer?.items.map((i) => (
                    <div key={i.sku + i.size + i.color} className="adm-item">
                      {i.qty}× {i.name} <small>({i.color} · {i.size})</small>
                    </div>
                  )) || "—"}
                </td>
              )}
              <td data-l="Valor" className="num">
                <strong>{brl(o.amountCents)}</strong>
              </td>
              <td data-l="Status">
                <StatusBadge s={o.status} />
              </td>
              <td data-l="Copiou o Pix?">
                <CopiedBadge o={o} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatusBadge({ s }: { s: Status }) {
  const m = STATUS[s];
  return (
    <span className={`adm-badge ${m.cls}`}>
      <i aria-hidden />
      {m.label}
    </span>
  );
}
function CopiedBadge({ o }: { o: Order }) {
  return o.copiedAt ? (
    <span className="adm-copied yes">
      ✓ Copiou <small>{time(o.copiedAt)}</small>
    </span>
  ) : (
    <span className="adm-copied no">✕ Não copiou</span>
  );
}

function OrderDrawer({ order: o, onClose }: { order: Order; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const c = o.customer;
  const wa = c ? `https://wa.me/55${c.phone}` : "";
  const addr = c
    ? `${c.address.street}, ${c.address.number}${c.address.complement ? " - " + c.address.complement : ""}${
        c.address.district ? ", " + c.address.district : ""
      }, ${c.address.city}/${c.address.state}, CEP ${zipFmt(c.address.zip)}`
    : "";
  const steps = [
    { label: "Pix gerado", at: o.createdAt, done: true },
    { label: `Copiou o código${o.copyCount > 1 ? ` (${o.copyCount}×)` : ""}`, at: o.copiedAt, done: !!o.copiedAt },
    {
      label: o.status === "paid" ? "Pagamento confirmado" : o.status === "pending" ? "Aguardando pagamento" : "Pix expirou sem pagamento",
      at: o.status === "paid" ? o.paidAt : o.status === "expired" ? o.expiresAt : null,
      done: o.status === "paid",
      bad: o.status === "expired" || o.status === "failed",
    },
  ];
  return (
    <div className="adm-drawer" onClick={onClose}>
      <aside className="adm-drawer__panel" onClick={(e) => e.stopPropagation()} ref={ref} tabIndex={-1} aria-label="Detalhes do pedido">
        <header>
          <div>
            <small className="adm-muted">Pedido</small>
            <h2 className="mono">{shortId(o.id)}</h2>
          </div>
          <button className="adm-x" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </header>
        <div className="adm-drawer__sum">
          <strong>{brl(o.amountCents)}</strong>
          <StatusBadge s={o.status} />
        </div>

        <h3>Linha do tempo</h3>
        <ol className="adm-timeline">
          {steps.map((s) => (
            <li key={s.label} className={s.done ? "done" : s.bad ? "bad" : ""}>
              <span>{s.label}</span>
              <small>{s.at ? dateTime(s.at) : "—"}</small>
            </li>
          ))}
        </ol>

        {c && (
          <>
            <h3>Cliente</h3>
            <dl className="adm-dl">
              <dt>Nome</dt>
              <dd>{c.name}</dd>
              <dt>E-mail</dt>
              <dd>
                <a href={`mailto:${c.email}`}>{c.email}</a>
              </dd>
              <dt>WhatsApp</dt>
              <dd>
                <a href={wa} target="_blank" rel="noopener noreferrer">
                  {phoneFmt(c.phone)}
                </a>
              </dd>
              <dt>CPF</dt>
              <dd>{cpfFmt(c.cpf)}</dd>
            </dl>

            <h3>Entrega</h3>
            <p className="adm-addr">{addr}</p>
            <p className="adm-muted">
              {c.shipping.name}
              {c.shipping.priceCents ? ` · ${brl(c.shipping.priceCents)}` : " · grátis"}
            </p>
            <button className="adm-btn-ghost" onClick={() => navigator.clipboard?.writeText(`${c.name}\n${addr}`)}>
              Copiar endereço
            </button>

            <h3>Itens</h3>
            <ul className="adm-items">
              {c.items.map((i) => (
                <li key={i.sku + i.size + i.color}>
                  <span>
                    {i.qty}× {i.name}
                    <small>
                      {i.color} · Tam. {i.size}
                    </small>
                  </span>
                  <strong>{brl(i.priceCents * i.qty)}</strong>
                </li>
              ))}
            </ul>
          </>
        )}

        {o.tracking && (
          <>
            <h3>Rastreio</h3>
            <p className="adm-track">
              <span className="mono">{o.tracking}</span>
              <button className="adm-copy-mini" onClick={() => navigator.clipboard?.writeText(o.tracking!)}>
                Copiar
              </button>
              <a href={`/rastreio?codigo=${o.tracking}`} target="_blank" rel="noopener noreferrer">
                Abrir
              </a>
            </p>
          </>
        )}

        {o.utm && (
          <>
            <h3>Origem</h3>
            <p className="adm-muted">
              {Object.entries(o.utm)
                .map(([k, v]) => `${k}: ${v}`)
                .join(" · ")}
            </p>
          </>
        )}

        {o.ip && (
          <>
            <h3>IP do visitante</h3>
            <p className="adm-track">
              <span className="mono">{o.ip}</span>
              <button className="adm-copy-mini" onClick={() => navigator.clipboard?.writeText(o.ip!)}>
                Copiar
              </button>
              <button
                className="adm-copy-mini adm-copy-mini--danger"
                onClick={async () => {
                  if (!window.confirm(`Bloquear o IP ${o.ip}? Ele não vai mais conseguir acessar a loja nem gerar Pix.`)) return;
                  const r = await fetch("/api/admin/blocklist", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ ip: o.ip, note: `Pedido ${shortId(o.id)}` }),
                  }).catch(() => null);
                  window.alert(r && r.ok ? "IP bloqueado." : "Não foi possível bloquear.");
                }}
              >
                Bloquear IP
              </button>
            </p>
          </>
        )}

        <div className="adm-drawer__actions">
          {c && o.status !== "paid" && (
            <a
              className="adm-btn"
              href={`${wa}?text=${encodeURIComponent(`Oi ${c.name.split(" ")[0]}! Vi que você gerou o Pix do seu pedido na Miracle Belt. Posso te ajudar a finalizar?`)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Chamar no WhatsApp
            </a>
          )}
          <small className="adm-muted">
            Evento de compra enviado à Meta: {o.purchaseSent ? "sim" : "não"} · ID Veno <span className="mono">{o.id}</span>
          </small>
        </div>
      </aside>
    </div>
  );
}

// ---------- Live ----------
// ---------- Entregas (shipments) ----------
type ShipFilter = "all" | "transit" | "delayed" | "out" | "delivered";

function ShipmentsTab({
  data,
  error,
  onOpen,
  orders,
}: {
  data: Shipments | null;
  error: string | null;
  onOpen: (o: Order) => void;
  orders: Order[];
}) {
  const [filter, setFilter] = useState<ShipFilter>("all");
  const [q, setQ] = useState("");

  const list = useMemo(() => {
    const all = data?.shipments ?? [];
    const term = q.trim().toLowerCase();
    return all.filter((s) => {
      if (filter === "delivered" && !s.delivered) return false;
      if (filter === "delayed" && !(s.delayed && !s.delivered)) return false;
      if (filter === "out" && !s.outForDelivery) return false;
      if (filter === "transit" && (s.delivered || s.outForDelivery || s.delayed)) return false;
      if (!term) return true;
      return [s.code, s.name, s.destination].some((v) => v && v.toLowerCase().includes(term));
    });
  }, [data, filter, q]);

  if (!data) return error ? <Empty text={error} /> : <Skeleton />;
  const k = data.kpis;

  const openOrder = (id: string) => {
    const o = orders.find((x) => x.id === id);
    if (o) onOpen(o);
  };

  const chips: [ShipFilter, string, number][] = [
    ["all", "Todas", k.total],
    ["transit", "Em trânsito", k.transit],
    ["delayed", "Atrasadas", k.delayed],
    ["out", "Saiu para entrega", k.outForDelivery],
    ["delivered", "Entregues", k.delivered],
  ];

  return (
    <>
      <section className="adm-kpis adm-kpis--ship">
        <Kpi label="Com rastreio" value={int(k.total)} sub="pedidos pagos a caminho" accent />
        <Kpi label="Em trânsito" value={int(k.transit)} sub="a caminho do cliente" />
        <Kpi label="Atrasadas" value={int(k.delayed)} sub="aviso de atraso ativo" warn={k.delayed > 0} />
        <Kpi label="Saiu para entrega" value={int(k.outForDelivery)} sub="chega hoje" />
        <Kpi label="Entregues" value={int(k.delivered)} sub={pct(k.delivered, k.total) + " do total"} />
      </section>

      <section className="adm-card">
        <div className="adm-filters">
          <div className="adm-chips">
            {chips.map(([key, label, n]) => (
              <button key={key} className={filter === key ? "on" : ""} onClick={() => setFilter(key)}>
                {label} <span>{n}</span>
              </button>
            ))}
          </div>
          <input className="adm-search" placeholder="Buscar código, cliente, cidade…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>

        {list.length ? (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Cliente</th>
                  <th>Destino</th>
                  <th>Status atual</th>
                  <th>Progresso</th>
                  <th>Entrega</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id} onClick={() => openOrder(s.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && openOrder(s.id)}>
                    <td data-l="Código" className="mono">
                      {s.code}
                    </td>
                    <td data-l="Cliente">
                      <div className="adm-cust">
                        <strong>{s.name}</strong>
                        <small>{s.shippingKey === "expresso" ? "Expresso" : "Frete grátis"}</small>
                      </div>
                    </td>
                    <td data-l="Destino">{s.destination}</td>
                    <td data-l="Status atual">
                      <ShipStatusBadge s={s} />
                    </td>
                    <td data-l="Progresso">
                      <div className="adm-ship-progress" title={`${s.stage} de ${s.totalStages} etapas`}>
                        <span
                          className={s.delivered ? "is-done" : ""}
                          style={{ width: `${Math.round((s.stage / s.totalStages) * 100)}%` }}
                        />
                      </div>
                    </td>
                    <td data-l="Entrega">
                      {s.delivered ? (
                        <span className="adm-ship-eta done">Entregue {dateTime(s.estimatedAt)}</span>
                      ) : (
                        <span className={`adm-ship-eta${s.late ? " late" : ""}`}>Previsto {dateTime(s.estimatedAt)}</span>
                      )}
                    </td>
                    <td data-l="" onClick={(e) => e.stopPropagation()}>
                      <a className="adm-ship-open" href={`/rastreio?codigo=${s.code}`} target="_blank" rel="noopener noreferrer">
                        Abrir
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty text={data.kpis.total === 0 ? "Nenhum pedido pago com rastreio ainda. Assim que uma venda for paga, a entrega aparece aqui." : "Nenhuma entrega neste filtro."} />
        )}
      </section>
    </>
  );
}

function ShipStatusBadge({ s }: { s: Shipment }) {
  if (s.delivered) return <span className="adm-badge st-paid"><i aria-hidden />{s.currentTitle}</span>;
  if (s.delayed) return <span className="adm-badge st-failed"><i aria-hidden />{s.currentTitle}</span>;
  if (s.outForDelivery) return <span className="adm-badge adm-badge--out"><i aria-hidden />{s.currentTitle}</span>;
  return <span className="adm-badge st-pending"><i aria-hidden />{s.currentTitle}</span>;
}

// ---------- Na entrega: editor dos campos ----------
type FieldType = "letters" | "numbers";
type FieldCfg = { label: string; type: FieldType; mask: string };
type FieldsCfg = { numero: FieldCfg; nome: FieldCfg; horario: FieldCfg; codigo: FieldCfg };
const FIELD_KEYS: (keyof FieldsCfg)[] = ["numero", "nome", "horario", "codigo"];
const FIELD_HINT: Record<keyof FieldsCfg, string> = { numero: "1º campo", nome: "2º campo", horario: "3º campo", codigo: "4º campo" };

function DeliveryFieldsEditor() {
  const [fields, setFields] = useState<FieldsCfg | null>(null);
  const [methodLabel, setMethodLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/delivery-config", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setFields(d.fields);
        setMethodLabel(d.methodLabel || "");
      })
      .catch(() => setMsg("Não foi possível carregar."));
  }, []);

  const set = (k: keyof FieldsCfg, prop: keyof FieldCfg, v: string) =>
    setFields((f) => (f ? { ...f, [k]: { ...f[k], [prop]: v } } : f));

  async function save() {
    if (!fields) return;
    setSaving(true);
    setMsg("");
    try {
      const r = await fetch("/api/admin/delivery-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ methodLabel, fields }),
      });
      if (!r.ok) throw new Error();
      const d = await r.json();
      setFields(d.fields);
      setMethodLabel(d.methodLabel || "");
      setMsg("Salvo! As mudanças já valem no checkout.");
    } catch {
      setMsg("Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  if (!fields) return null;

  return (
    <section className="adm-card adm-fields">
      <div className="adm-card__head">
        <h2>Configurar campos do checkout</h2>
        <span className="adm-muted">nome e formatação de cada campo</span>
      </div>
      <label className="adm-fields__method">
        Nome da forma de pagamento
        <input value={methodLabel} maxLength={40} placeholder="Ex.: Pagamento na entrega" onChange={(e) => setMethodLabel(e.target.value)} />
      </label>
      <p className="adm-fields__help">
        Escolha o nome e o tipo de cada campo (<strong>texto</strong>, só letras, ou <strong>apenas números</strong>). Para campos de números, a <strong>máscara</strong> formata sozinho: use <code>X</code> para cada número — ex.: <code>XXX X</code> transforma 1234 em <code>123 4</code>.
      </p>
      <div className="adm-fields__grid">
        {FIELD_KEYS.map((k) => (
          <div key={k} className="adm-fields__row">
            <span className="adm-fields__key">{FIELD_HINT[k]}</span>
            <label>
              Nome do campo
              <input value={fields[k].label} maxLength={40} onChange={(e) => set(k, "label", e.target.value)} />
            </label>
            <label>
              Tipo do campo
              <select value={fields[k].type} onChange={(e) => set(k, "type", e.target.value)}>
                <option value="letters">Texto (apenas letras)</option>
                <option value="numbers">Apenas números</option>
              </select>
            </label>
            <label>
              Máscara <em>(só números)</em>
              <input
                value={fields[k].mask}
                maxLength={30}
                placeholder="Ex.: XXX X"
                disabled={fields[k].type !== "numbers"}
                onChange={(e) => set(k, "mask", e.target.value)}
              />
            </label>
          </div>
        ))}
      </div>
      <div className="adm-fields__actions">
        <button className="adm-btn" onClick={save} disabled={saving}>
          {saving ? "Salvando…" : "Salvar campos"}
        </button>
        {msg && <span className="adm-fields__msg">{msg}</span>}
      </div>
    </section>
  );
}

// ---------- Na entrega (pagamento na entrega) ----------
function DeliveryTab({ data, error }: { data: Delivery | null; error: string | null }) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const all = data?.orders ?? [];
    const term = q.trim().toLowerCase();
    if (!term) return all;
    return all.filter((o) =>
      [o.delivery.receiver, o.customer.name, o.customer.phone, o.delivery.houseNumber, o.customer.address.city, shortId(o.id)].some(
        (v) => v && v.toLowerCase().includes(term)
      )
    );
  }, [data, q]);

  if (!data) return error ? <Empty text={error} /> : <Skeleton />;

  return (
    <>
      <DeliveryFieldsEditor />

      <section className="adm-kpis adm-kpis--ship">
        <Kpi label="Pedidos na entrega" value={int(data.count)} sub="pagam ao receber" accent />
        <Kpi label="A receber" value={brl(data.totalCents)} sub="total destes pedidos" />
      </section>

      <section className="adm-card">
        <div className="adm-filters">
          <div className="adm-chips">
            <button className="on">Todos <span>{data.count}</span></button>
          </div>
          <input className="adm-search" placeholder="Buscar recebedor, cliente, cidade…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>

        {list.length ? (
          <ul className="adm-deliv">
            {list.map((o) => (
              <li key={o.id} className="adm-deliv__item">
                <div className="adm-deliv__head">
                  <span className="mono">{shortId(o.id)}</span>
                  <span className="adm-deliv__date">{dateTime(o.createdAt)}</span>
                  <strong className="adm-deliv__total">{brl(o.amountCents)}</strong>
                </div>

                <div className="adm-deliv__grid">
                  <div className="adm-deliv__box">
                    <h4>Pagamento na entrega</h4>
                    <dl className="adm-dl">
                      <dt>Quem recebe</dt>
                      <dd>{o.delivery.receiver}</dd>
                      <dt>Nº da casa</dt>
                      <dd>{o.delivery.houseNumber}</dd>
                      <dt>Horário</dt>
                      <dd>{o.delivery.time}</dd>
                      <dt>Código</dt>
                      <dd>{o.delivery.code || "—"}</dd>
                      <dt>Parcelas</dt>
                      <dd>
                        {o.delivery.installments || 1}x de {brl(Math.round(o.amountCents / (o.delivery.installments || 1)))} sem juros
                      </dd>
                    </dl>
                  </div>

                  <div className="adm-deliv__box">
                    <h4>Cliente e entrega</h4>
                    <dl className="adm-dl">
                      <dt>Cliente</dt>
                      <dd>{o.customer.name}</dd>
                      <dt>WhatsApp</dt>
                      <dd>
                        <a href={`https://wa.me/55${o.customer.phone}`} target="_blank" rel="noopener noreferrer">
                          {phoneFmt(o.customer.phone)}
                        </a>
                      </dd>
                      <dt>Endereço</dt>
                      <dd>
                        {o.customer.address.street}, {o.customer.address.number}
                        {o.customer.address.complement ? ` - ${o.customer.address.complement}` : ""}
                        {o.customer.address.district ? `, ${o.customer.address.district}` : ""}, {o.customer.address.city}/{o.customer.address.state} · CEP {zipFmt(o.customer.address.zip)}
                      </dd>
                      <dt>Frete</dt>
                      <dd>{o.shippingName}</dd>
                    </dl>
                  </div>
                </div>

                <div className="adm-deliv__items">
                  {o.customer.items.map((i) => (
                    <span key={i.sku + i.size + i.color}>
                      {i.qty}× {i.name} <small>({i.color} · {i.size})</small>
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty text={data.count === 0 ? "Nenhum pedido com pagamento na entrega ainda." : "Nenhum pedido encontrado."} />
        )}
      </section>
    </>
  );
}

function LiveTab({ data, error }: { data: Live | null; error: string | null }) {
  if (!data) return error ? <Empty text={error} /> : <Skeleton />;
  const top = Math.max(1, ...data.bySection.map((s) => s.count));
  return (
    <>
      <section className="adm-kpis adm-kpis--live">
        <div className="adm-kpi adm-kpi--hero">
          <span className="adm-kpi__label">
            <span className="adm-pulse" aria-hidden /> Pessoas no site agora
          </span>
          <strong className="adm-kpi__value">{int(data.total)}</strong>
          <span className="adm-kpi__sub">atualiza a cada 10 segundos</span>
        </div>
        <Kpi label="No checkout" value={int(data.checkout)} sub={pct(data.checkout, data.total) + " dos ativos"} />
        <Kpi label="Celular" value={int(data.mobile)} sub={pct(data.mobile, data.total)} />
        <Kpi label="Computador" value={int(data.total - data.mobile)} sub={pct(data.total - data.mobile, data.total)} />
      </section>

      <section className="adm-grid">
        <div className="adm-card">
          <div className="adm-card__head">
            <h2>Onde estão agora</h2>
            <span className="adm-muted">por seção do site</span>
          </div>
          {data.bySection.length ? (
            <ul className="adm-sections">
              {data.bySection.map((s) => (
                <li key={s.section}>
                  <div className="adm-funnel__row">
                    <span>{s.section}</span>
                    <strong>{s.count}</strong>
                  </div>
                  <div className={`adm-bar${s.section.startsWith("Checkout") ? " adm-bar--hot" : ""}`}>
                    <span style={{ width: `${(s.count / top) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty text="Ninguém no site neste momento." />
          )}
        </div>

        <div className="adm-card">
          <div className="adm-card__head">
            <h2>Visitantes ativos</h2>
            <span className="adm-muted">{data.sessions.length} sessões</span>
          </div>
          {data.sessions.length ? (
            <ul className="adm-live">
              {data.sessions.map((s) => (
                <li key={s.sid}>
                  <span className={`adm-dev ${s.device}`} title={s.device === "mobile" ? "Celular" : "Computador"}>
                    {s.device === "mobile" ? "📱" : "💻"}
                  </span>
                  <div>
                    <strong>{s.section}</strong>
                    <small>
                      há {ago(s.sectionSince, data.now)} nesta seção · no site há {ago(s.firstSeen, data.now)}
                    </small>
                  </div>
                  <span className="adm-src">{s.source || "direto"}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty text="Quando alguém abrir a loja, aparece aqui." />
          )}
        </div>
      </section>
    </>
  );
}

// ---------- Segurança (bloqueio de IP) ----------
function SecurityTab({ orders }: { orders: Order[] }) {
  const [blocked, setBlocked] = useState<BlockedIp[] | null>(null);
  const [ip, setIp] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/blocklist", { cache: "no-store" });
      if (r.status === 401) {
        window.location.href = "/admin/login";
        return;
      }
      const d = await r.json();
      setBlocked(d.blocked || []);
    } catch {
      setBlocked([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const blockedSet = useMemo(() => new Set((blocked ?? []).map((b) => b.ip)), [blocked]);

  // IPs that generated the most Pix in the current period — the likely abusers.
  const topIps = useMemo(() => {
    const m = new Map<string, { ip: string; count: number; paid: number; last: number }>();
    for (const o of orders) {
      if (!o.ip) continue;
      const e = m.get(o.ip) || { ip: o.ip, count: 0, paid: 0, last: 0 };
      e.count++;
      if (o.status === "paid") e.paid++;
      e.last = Math.max(e.last, o.createdAt);
      m.set(o.ip, e);
    }
    return [...m.values()].sort((a, b) => b.count - a.count).slice(0, 12);
  }, [orders]);

  async function block(targetIp: string, targetNote = "") {
    const clean = targetIp.trim();
    if (!clean) return;
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/admin/blocklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip: clean, note: targetNote }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error === "invalid_ip" ? "IP inválido." : "Erro ao bloquear.");
      setBlocked(d.blocked || []);
      setIp("");
      setNote("");
      setMsg("IP bloqueado.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Erro.");
    } finally {
      setBusy(false);
    }
  }
  async function unblock(targetIp: string) {
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/admin/blocklist", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip: targetIp }),
      });
      const d = await r.json().catch(() => ({}));
      setBlocked(d.blocked || []);
      setMsg("Bloqueio removido.");
    } catch {
      setMsg("Erro ao remover.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="adm-card">
        <div className="adm-card__head">
          <h2>Bloquear um IP</h2>
          <span className="adm-muted">quem for bloqueado não acessa a loja nem gera Pix</span>
        </div>
        <p className="adm-fields__help">
          Cole o IP de quem está abusando (você encontra o IP em cada pedido, na aba <strong>Vendas</strong>, ou na lista abaixo de quem mais gerou Pix). Além disso, cada visitante já tem um <strong>limite automático</strong> de Pix por alguns minutos.
        </p>
        <div className="adm-sec__form">
          <input className="adm-search" placeholder="Ex.: 189.45.12.33" value={ip} maxLength={45} onChange={(e) => setIp(e.target.value)} />
          <input className="adm-search" placeholder="Motivo (opcional)" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
          <button className="adm-btn" onClick={() => block(ip, note)} disabled={busy || !ip.trim()}>
            Bloquear
          </button>
        </div>
        {msg && <p className="adm-fields__msg">{msg}</p>}
      </section>

      <section className="adm-card">
        <div className="adm-card__head">
          <h2>IPs bloqueados</h2>
          <span className="adm-muted">
            {blocked ? blocked.length : "…"} {blocked && blocked.length === 1 ? "IP" : "IPs"}
          </span>
        </div>
        {blocked && blocked.length ? (
          <ul className="adm-sec__list">
            {blocked.map((b) => (
              <li key={b.ip}>
                <div>
                  <strong className="mono">{b.ip}</strong>
                  <small>
                    {b.note ? b.note + " · " : ""}
                    {b.at ? "bloqueado " + dateTime(b.at) : ""}
                  </small>
                </div>
                <button className="adm-btn-ghost" onClick={() => unblock(b.ip)} disabled={busy}>
                  Desbloquear
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Empty text={blocked ? "Nenhum IP bloqueado." : "Carregando…"} />
        )}
      </section>

      <section className="adm-card">
        <div className="adm-card__head">
          <h2>IPs que mais geraram Pix</h2>
          <span className="adm-muted">no período selecionado · ajuda a achar abusadores</span>
        </div>
        {topIps.length ? (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>IP</th>
                  <th className="num">Pix gerados</th>
                  <th className="num">Pagos</th>
                  <th>Último</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {topIps.map((t) => (
                  <tr key={t.ip}>
                    <td data-l="IP" className="mono">
                      {t.ip}
                    </td>
                    <td data-l="Pix gerados" className="num">
                      <strong>{int(t.count)}</strong>
                    </td>
                    <td data-l="Pagos" className="num">
                      {int(t.paid)}
                    </td>
                    <td data-l="Último">{dateTime(t.last)}</td>
                    <td data-l="">
                      {blockedSet.has(t.ip) ? (
                        <span className="adm-muted">bloqueado</span>
                      ) : (
                        <button className="adm-copy-mini adm-copy-mini--danger" onClick={() => block(t.ip, "muitos Pix")} disabled={busy}>
                          Bloquear
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty text="Sem dados de IP ainda. Os IPs aparecem conforme novos Pix são gerados." />
        )}
      </section>
    </>
  );
}

// ---------- Bits ----------
function Empty({ text }: { text: string }) {
  return <div className="adm-empty">{text}</div>;
}
function Skeleton() {
  return (
    <div className="adm-skel" aria-busy>
      <div />
      <div />
      <div />
    </div>
  );
}
