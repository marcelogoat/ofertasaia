import "server-only";
import { randomInt } from "node:crypto";

/**
 * Package tracking, Correios-style. The status is NEVER stored: it's computed from the
 * moment the Pix was paid, the shipping type and the business-day calendar, so it moves
 * forward on its own over time. Delivery lands exactly on the deadline:
 *   - Frete Grátis  -> 7th business day
 *   - Frete Expresso -> 4th business day
 */

// Brazil (BRT) is a fixed UTC-3 (no daylight saving since 2019).
const TZ_MS = 3 * 3600_000;
const brWall = (ms: number) => new Date(ms - TZ_MS); // a Date whose UTC fields are the BR wall clock
const fromBrWall = (d: Date) => d.getTime() + TZ_MS;

/** n-th business day after `d` (BR wall-clock Date), skipping Sat/Sun. */
function addBusinessDays(d: Date, n: number) {
  const r = new Date(d.getTime());
  let left = n;
  while (left > 0) {
    r.setUTCDate(r.getUTCDate() + 1);
    const g = r.getUTCDay();
    if (g !== 0 && g !== 6) left--;
  }
  return r;
}

type StepTpl = {
  day: number; // business-day offset from payment (0 = payment day)
  hoursAfterPaid?: number; // for same-day steps, offset from the paid instant
  hour?: number;
  minute?: number;
  title: string;
  detail: (city: string, uf: string) => string;
  final?: boolean;
  delay?: boolean; // the "delivery delayed" notice
};

const UF = (uf: string) => (uf || "").toUpperCase();
const CITY = (c: string) => (c || "sua cidade").toUpperCase();

// Frete Grátis + Seguro Entrega — delivery on the 7th business day.
const STEPS_GRATIS: StepTpl[] = [
  { day: 0, hoursAfterPaid: 0, title: "Pagamento confirmado", detail: () => "Pagamento via Pix aprovado. Seu pedido entrou na fila de separação." },
  { day: 0, hoursAfterPaid: 3, title: "Pedido em preparação", detail: () => "Seu pedido está sendo separado e embalado no centro de distribuição." },
  { day: 1, hour: 10, minute: 20, title: "Objeto postado", detail: () => "Objeto recebido pela transportadora / Correios. Aguardando encaminhamento." },
  { day: 2, hour: 14, minute: 5, title: "Objeto em trânsito", detail: () => "Objeto encaminhado para a unidade de tratamento de origem." },
  { day: 3, hour: 9, minute: 40, title: "Objeto em trânsito", detail: () => "Objeto em trânsito entre as unidades. Por favor, aguarde." },
  { day: 5, hour: 11, minute: 15, title: "Objeto em trânsito", detail: (c, u) => `Objeto encaminhado para a unidade de distribuição em ${CITY(c)}/${UF(u)}.` },
  { day: 6, hour: 19, minute: 30, title: "Na unidade de distribuição", detail: (c, u) => `Objeto chegou na unidade de distribuição de ${CITY(c)}/${UF(u)}.` },
  { day: 7, hour: 8, minute: 25, title: "Saiu para entrega", detail: (c, u) => `Objeto saiu para entrega ao destinatário em ${CITY(c)}/${UF(u)}.` },
  { day: 7, hour: 15, minute: 40, title: "Objeto entregue", detail: (c, u) => `Objeto entregue ao destinatário em ${CITY(c)}/${UF(u)}.`, final: true },
];

/**
 * Frete Expresso Prioritário. Originally promised for the 4th business day, but on that day a
 * delay notice appears and the delivery is pushed to the 7th business day (same as the free one).
 * The ETA shown to the customer is the 4th day until the delay fires, then the 7th day.
 */
const STEPS_EXPRESSO: StepTpl[] = [
  { day: 0, hoursAfterPaid: 0, title: "Pagamento confirmado", detail: () => "Pagamento via Pix aprovado. Pedido prioritário em separação." },
  { day: 0, hoursAfterPaid: 2, title: "Pedido em preparação", detail: () => "Seu pedido está sendo separado e embalado com prioridade." },
  { day: 1, hour: 9, minute: 30, title: "Objeto postado", detail: () => "Objeto postado com prioridade e recebido pela transportadora / Correios." },
  { day: 2, hour: 13, minute: 10, title: "Objeto em trânsito", detail: () => "Objeto em trânsito, encaminhado para a unidade de distribuição." },
  { day: 3, hour: 18, minute: 50, title: "Na unidade de distribuição", detail: (c, u) => `Objeto chegou na unidade de distribuição de ${CITY(c)}/${UF(u)}.` },
  {
    day: 4,
    hour: 8,
    minute: 15,
    title: "Entrega atrasada",
    detail: () => "Identificamos um atraso inesperado na rota de entrega. A nova previsão de entrega passou para o 7º dia útil. Pedimos desculpas pelo transtorno — seu pedido continua a caminho.",
    delay: true,
  },
  { day: 5, hour: 11, minute: 40, title: "Objeto em trânsito", detail: () => "Objeto reencaminhado após o atraso. Em trânsito para nova tentativa de entrega." },
  { day: 6, hour: 19, minute: 30, title: "Na unidade de distribuição", detail: (c, u) => `Objeto chegou novamente na unidade de distribuição de ${CITY(c)}/${UF(u)}.` },
  { day: 7, hour: 8, minute: 25, title: "Saiu para entrega", detail: (c, u) => `Objeto saiu para entrega ao destinatário em ${CITY(c)}/${UF(u)}.` },
  { day: 7, hour: 15, minute: 40, title: "Objeto entregue", detail: (c, u) => `Objeto entregue ao destinatário em ${CITY(c)}/${UF(u)}.`, final: true },
];

export function stepsFor(shippingKey: string) {
  return shippingKey === "expresso" ? STEPS_EXPRESSO : STEPS_GRATIS;
}

export type TrackEvent = { at: number; title: string; detail: string; done: boolean; final?: boolean; delay?: boolean };
export type Tracking = {
  code: string;
  shippingKey: string;
  shippingName: string;
  paidAt: number;
  estimatedAt: number; // currently shown delivery estimate (may move after the delay)
  delivered: boolean;
  delayed: boolean; // the delay notice has fired and it isn't delivered yet
  current: { title: string; detail: string; at: number; delay?: boolean } | null;
  events: TrackEvent[]; // whole timeline, newest first; `done` marks what already happened
};

function stepTime(paidAt: number, s: StepTpl) {
  if (s.day === 0 && s.hoursAfterPaid != null) return paidAt + s.hoursAfterPaid * 3600_000;
  const base = brWall(paidAt);
  const day = s.day === 0 ? base : addBusinessDays(base, s.day);
  day.setUTCHours(s.hour ?? 9, s.minute ?? 0, 0, 0);
  return fromBrWall(day);
}

export function computeTracking(opts: {
  code: string;
  paidAt: number;
  shippingKey: string;
  shippingName: string;
  city: string;
  state: string;
  now?: number;
}): Tracking {
  const now = opts.now ?? Date.now();
  const steps = stepsFor(opts.shippingKey);
  const all = steps.map((s) => {
    const at = stepTime(opts.paidAt, s);
    return { at, title: s.title, detail: s.detail(opts.city, opts.state), final: s.final, delay: s.delay, done: at <= now } as TrackEvent;
  });

  const finalAt = all[all.length - 1].at;
  const delayEvent = all.find((e) => e.delay) || null;
  const delayed = !!delayEvent && delayEvent.done && now < finalAt;

  // ETA shown to the customer. Before the delay notice, the express order still promises the
  // original (earlier) date; once the delay fires, the ETA becomes the real delivery day.
  let estimatedAt = finalAt;
  if (delayEvent && !delayEvent.done) {
    // Original promise: the 4th business day, same hour the delivery would have been.
    estimatedAt = stepTime(opts.paidAt, { day: 4, hour: 15, minute: 40, title: "", detail: () => "" });
  }

  const doneEvents = all.filter((e) => e.done);
  const current = doneEvents.length ? doneEvents[doneEvents.length - 1] : null;
  return {
    code: opts.code,
    shippingKey: opts.shippingKey,
    shippingName: opts.shippingName,
    paidAt: opts.paidAt,
    estimatedAt,
    delivered: now >= finalAt,
    delayed,
    current: current ? { title: current.title, detail: current.detail, at: current.at, delay: current.delay } : null,
    events: doneEvents.reverse(),
  };
}

/** Correios-style code: BL + 9 digits + BR. The digits are random so codes can't be guessed. */
export function generateTrackingCode() {
  let digits = "";
  for (let i = 0; i < 9; i++) digits += randomInt(0, 10);
  return `BL${digits}BR`;
}

export const isTrackingCode = (code: string) => /^BL\d{9}BR$/.test(code);
