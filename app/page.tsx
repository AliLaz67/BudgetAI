"use client";

import React, { useEffect, useMemo, useState } from "react";

type Category =
  | "Boende"
  | "Mat"
  | "Transport"
  | "Abonnemang"
  | "Nöje"
  | "Sparande"
  | "Övrigt";

type Tx = {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number; // positive number (expense)
  description: string;
  category: Category;
  confidence: number; // 0..1
};

type Mapping = {
  pattern: string; // lowercased keyword
  category: Category;
};

type AppState = {
  netSalary: number;
  transactions: Tx[];
  mappings: Mapping[];
  monthISO: string; // YYYY-MM
};

const STORAGE_KEY = "budgetai:v1";

const CATEGORIES: Category[] = [
  "Boende",
  "Mat",
  "Transport",
  "Abonnemang",
  "Nöje",
  "Sparande",
  "Övrigt",
];

// Enkla “rimliga” standardbudgetar – du kan ändra logiken senare.
const DEFAULT_BUDGET_SPLIT: Record<Category, number> = {
  Boende: 0.35,
  Mat: 0.16,
  Transport: 0.08,
  Abonnemang: 0.05,
  Nöje: 0.12,
  Sparande: 0.14,
  Övrigt: 0.10,
};

// Standardregler (snabb, stabil kategorisering utan AI)
const BASE_RULES: Mapping[] = [
  { pattern: "hyra", category: "Boende" },
  { pattern: "brf", category: "Boende" },
  { pattern: "el", category: "Boende" },
  { pattern: "hemförsäkring", category: "Boende" },
  { pattern: "ica", category: "Mat" },
  { pattern: "coop", category: "Mat" },
  { pattern: "willys", category: "Mat" },
  { pattern: "hemköp", category: "Mat" },
  { pattern: "lidl", category: "Mat" },
  { pattern: "max", category: "Mat" },
  { pattern: "mcdonald", category: "Mat" },
  { pattern: "foodora", category: "Mat" },
  { pattern: "uber eats", category: "Mat" },
  { pattern: "bolt food", category: "Mat" },
  { pattern: "västtrafik", category: "Transport" },
  { pattern: "sj", category: "Transport" },
  { pattern: "sl", category: "Transport" },
  { pattern: "circle k", category: "Transport" },
  { pattern: "okq8", category: "Transport" },
  { pattern: "shell", category: "Transport" },
  { pattern: "spotify", category: "Abonnemang" },
  { pattern: "netflix", category: "Abonnemang" },
  { pattern: "hbo", category: "Abonnemang" },
  { pattern: "viaplay", category: "Abonnemang" },
  { pattern: "apple.com/bill", category: "Abonnemang" },
  { pattern: "google storage", category: "Abonnemang" },
  { pattern: "gym", category: "Abonnemang" },
  { pattern: "sats", category: "Abonnemang" },
  { pattern: "nordic wellness", category: "Abonnemang" },
];

function todayISO(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}
function currentMonthISO(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${yyyy}-${mm}`;
}
function clamp01(x: number) {
  return Math.max(0, Math.min(1, x));
}
function formatSEK(n: number) {
  return new Intl.NumberFormat("sv-SE", { style: "currency", currency: "SEK" }).format(n);
}

function normalize(s: string) {
  return s.trim().toLowerCase();
}

function classify(description: string, mappings: Mapping[]): { category: Category; confidence: number } {
  const d = normalize(description);

  // 1) användarens “inlärda” mappings först (starkast)
  for (const m of mappings) {
    if (m.pattern && d.includes(m.pattern)) return { category: m.category, confidence: 0.95 };
  }

  // 2) basregler
  for (const m of BASE_RULES) {
    if (d.includes(m.pattern)) return { category: m.category, confidence: 0.75 };
  }

  return { category: "Övrigt", confidence: 0.35 };
}

function loadState(): AppState {
  if (typeof window === "undefined") {
    return { netSalary: 0, transactions: [], mappings: [], monthISO: currentMonthISO() };
  }
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return { netSalary: 0, transactions: [], mappings: [], monthISO: currentMonthISO() };
  try {
    const parsed = JSON.parse(raw) as AppState;
    return {
      netSalary: Number(parsed.netSalary || 0),
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      mappings: Array.isArray(parsed.mappings) ? parsed.mappings : [],
      monthISO: parsed.monthISO || currentMonthISO(),
    };
  } catch {
    return { netSalary: 0, transactions: [], mappings: [], monthISO: currentMonthISO() };
  }
}

function saveState(state: AppState) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function monthOf(dateISO: string) {
  return dateISO.slice(0, 7); // YYYY-MM
}

export default function Page() {
  const [state, setState] = useState<AppState>(() => ({
    netSalary: 0,
    transactions: [],
    mappings: [],
    monthISO: currentMonthISO(),
  }));

  const [form, setForm] = useState({ date: todayISO(), amount: "", description: "" });
  const [toast, setToast] = useState<string>("");

  useEffect(() => {
    const s = loadState();
    setState(s);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") saveState(state);
  }, [state]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const monthTx = useMemo(
    () => state.transactions.filter((t) => monthOf(t.date) === state.monthISO),
    [state.transactions, state.monthISO]
  );

  const spentTotal = useMemo(() => monthTx.reduce((sum, t) => sum + t.amount, 0), [monthTx]);
  const remaining = useMemo(() => Math.max(0, state.netSalary - spentTotal), [state.netSalary, spentTotal]);

  const byCategory = useMemo(() => {
    const init: Record<Category, number> = {
      Boende: 0,
      Mat: 0,
      Transport: 0,
      Abonnemang: 0,
      Nöje: 0,
      Sparande: 0,
      Övrigt: 0,
    };
    for (const t of monthTx) init[t.category] += t.amount;
    return init;
  }, [monthTx]);

  const recommendedBudget = useMemo(() => {
    const b: Record<Category, number> = {} as any;
    for (const c of CATEGORIES) b[c] = Math.round(state.netSalary * DEFAULT_BUDGET_SPLIT[c]);
    return b;
  }, [state.netSalary]);

  function addTransaction() {
    const amount = Number(String(form.amount).replace(",", "."));
    if (!form.description.trim()) return setToast("Skriv en beskrivning.");
    if (!Number.isFinite(amount) || amount <= 0) return setToast("Belopp måste vara > 0.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return setToast("Datumformat ska vara YYYY-MM-DD.");

    const { category, confidence } = classify(form.description, state.mappings);

    const tx: Tx = {
      id: crypto.randomUUID(),
      date: form.date,
      amount: Math.round(amount),
      description: form.description.trim(),
      category,
      confidence,
    };

    setState((s) => ({ ...s, transactions: [tx, ...s.transactions] }));
    setForm({ date: form.date, amount: "", description: "" });
    setToast(`Tillagt: ${formatSEK(tx.amount)} (${tx.category})`);
  }

  function updateTxCategory(id: string, newCategory: Category) {
    setState((s) => {
      const tx = s.transactions.find((t) => t.id === id);
      if (!tx) return s;

      // “Lärande”: skapa mapping från beskrivningens nyckelord (enkel men effektiv).
      // Vi tar första “ordet” (eller två) som är hyfsat långt, annars hela beskrivningen nedkortad.
      const tokens = normalize(tx.description)
        .replace(/[^a-zåäö0-9\s\*\/\.\-]/gi, "")
        .split(/\s+/)
        .filter(Boolean);

      let pattern = "";
      const candidate = tokens.find((w) => w.length >= 4 && !/^\d+$/.test(w));
      if (candidate) pattern = candidate;
      else pattern = normalize(tx.description).slice(0, 16);

      const already = s.mappings.some((m) => m.pattern === pattern);
      const newMappings = already ? s.mappings : [{ pattern, category: newCategory }, ...s.mappings];

      const updated = s.transactions.map((t) =>
        t.id === id ? { ...t, category: newCategory, confidence: clamp01(t.confidence + 0.2) } : t
      );

      return { ...s, transactions: updated, mappings: newMappings };
    });

    setToast("Kategori uppdaterad (jag lärde mig det där).");
  }

  function removeTx(id: string) {
    setState((s) => ({ ...s, transactions: s.transactions.filter((t) => t.id !== id) }));
    setToast("Tog bort utgift.");
  }

  function resetAll() {
    if (!confirm("Rensa allt? Detta går inte att ångra.")) return;
    const next: AppState = { netSalary: 0, transactions: [], mappings: [], monthISO: currentMonthISO() };
    setState(next);
    setToast("Allt rensat.");
  }

  function seedDemo() {
    const baseDate = `${state.monthISO}-`;
    const demo = [
      { date: baseDate + "01", amount: 8600, description: "HYRA", category: "Boende" as Category },
      { date: baseDate + "03", amount: 1120, description: "ICA Kvantum", category: "Mat" as Category },
      { date: baseDate + "05", amount: 399, description: "Spotify", category: "Abonnemang" as Category },
      { date: baseDate + "06", amount: 745, description: "Circle K", category: "Transport" as Category },
      { date: baseDate + "08", amount: 620, description: "Foodora", category: "Mat" as Category },
      { date: baseDate + "10", amount: 590, description: "Bio", category: "Nöje" as Category },
      { date: baseDate + "12", amount: 1500, description: "Överföring till sparande", category: "Sparande" as Category },
    ].map((x) => ({
      id: crypto.randomUUID(),
      date: x.date,
      amount: x.amount,
      description: x.description,
      category: x.category,
      confidence: 0.9,
    })) as Tx[];

    setState((s) => ({ ...s, transactions: [...demo, ...s.transactions] }));
    setToast("Demo-data inlagt.");
  }

  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: 18, fontFamily: "system-ui, -apple-system, Segoe UI, Roboto" }}>
      <header style={{ display: "flex", gap: 12, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 26 }}>BudgetAI (utan AI… än)</h1>
          <p style={{ margin: "6px 0 0", opacity: 0.8 }}>
            Nettolön in → utgifter in → kategorier + översikt ut. Inga konton, inget krångel.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button onClick={seedDemo} style={btn()}>
            Lägg demo-data
          </button>
          <button onClick={resetAll} style={btn("danger")}>
            Rensa allt
          </button>
        </div>
      </header>

      {toast && (
        <div style={{ marginTop: 12, padding: "10px 12px", border: "1px solid #ddd", borderRadius: 10 }}>
          {toast}
        </div>
      )}

      <section style={card()}>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "end" }}>
          <div style={{ minWidth: 220 }}>
            <label style={label()}>Nettolön (kr/mån)</label>
            <input
              inputMode="numeric"
              value={state.netSalary ? String(state.netSalary) : ""}
              onChange={(e) => {
                const v = Number(e.target.value.replace(",", "."));
                setState((s) => ({ ...s, netSalary: Number.isFinite(v) && v >= 0 ? Math.round(v) : 0 }));
              }}
              placeholder="t.ex. 32000"
              style={input()}
            />
          </div>

          <div style={{ minWidth: 160 }}>
            <label style={label()}>Månad</label>
            <input
              value={state.monthISO}
              onChange={(e) => setState((s) => ({ ...s, monthISO: e.target.value }))}
              placeholder="YYYY-MM"
              style={input()}
            />
          </div>

          <div style={{ flex: 1 }} />

          <div style={{ minWidth: 240 }}>
            <div style={{ fontSize: 13, opacity: 0.75 }}>Denna månad</div>
            <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 6 }}>
              <KPI title="Spenderat" value={formatSEK(spentTotal)} />
              <KPI title="Kvar" value={formatSEK(remaining)} />
            </div>
          </div>
        </div>
      </section>

      <section style={{ display: "grid", gridTemplateColumns: "1.1fr 0.9fr", gap: 14, marginTop: 14 }}>
        <div style={card()}>
          <h2 style={{ marginTop: 0, marginBottom: 10, fontSize: 18 }}>Lägg till utgift</h2>
          <div style={{ display: "grid", gridTemplateColumns: "140px 1fr 160px", gap: 10 }}>
            <div>
              <label style={label()}>Datum</label>
              <input value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} style={input()} />
            </div>
            <div>
              <label style={label()}>Beskrivning</label>
              <input
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder='t.ex. "ICA Kvantum", "HYRA", "Spotify"'
                style={input()}
              />
            </div>
            <div>
              <label style={label()}>Belopp (kr)</label>
              <input
                inputMode="numeric"
                value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                placeholder="t.ex. 549"
                style={input()}
              />
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, marginTop: 12, alignItems: "center" }}>
            <button onClick={addTransaction} style={btn()}>
              Lägg till
            </button>
            <span style={{ opacity: 0.75, fontSize: 13 }}>
              Tips: om du ändrar en kategori lär sig appen ditt mönster.
            </span>
          </div>

          <hr style={{ margin: "16px 0", border: 0, borderTop: "1px solid #eee" }} />

          <h3 style={{ margin: 0, fontSize: 16 }}>Transaktioner ({state.monthISO})</h3>

          {monthTx.length === 0 ? (
            <p style={{ opacity: 0.75 }}>Inga utgifter än. Lägg demo-data eller mata in några köp.</p>
          ) : (
            <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
              {monthTx.map((t) => (
                <div key={t.id} style={{ display: "grid", gridTemplateColumns: "96px 1fr 140px 160px 44px", gap: 10, alignItems: "center" }}>
                  <div style={{ fontSize: 13, opacity: 0.8 }}>{t.date}</div>
                  <div>
                    <div style={{ fontWeight: 600 }}>{t.description}</div>
                    <div style={{ fontSize: 12, opacity: 0.65 }}>
                      Förslag: {t.category} • säkerhet {Math.round(t.confidence * 100)}%
                    </div>
                  </div>
                  <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{formatSEK(t.amount)}</div>
                  <select
                    value={t.category}
                    onChange={(e) => updateTxCategory(t.id, e.target.value as Category)}
                    style={{ ...input(), height: 38 }}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <button onClick={() => removeTx(t.id)} title="Ta bort" style={iconBtn()}>
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={card()}>
          <h2 style={{ marginTop: 0, marginBottom: 10, fontSize: 18 }}>Budget & kategorier</h2>

          <div style={{ display: "grid", gap: 10 }}>
            {CATEGORIES.map((c) => {
              const spent = byCategory[c] || 0;
              const rec = recommendedBudget[c] || 0;
              const ratio = rec > 0 ? Math.min(1, spent / rec) : 0;
              const over = spent > rec && rec > 0;
              return (
                <div key={c} style={{ padding: 12, border: "1px solid #eee", borderRadius: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                    <div style={{ fontWeight: 700 }}>{c}</div>
                    <div style={{ fontVariantNumeric: "tabular-nums" }}>
                      {formatSEK(spent)} / {formatSEK(rec)}
                      {over ? " ⚠️" : ""}
                    </div>
                  </div>
                  <div style={{ height: 8, background: "#f0f0f0", borderRadius: 999, marginTop: 8, overflow: "hidden" }}>
                    <div style={{ width: `${Math.round(ratio * 100)}%`, height: "100%", background: "#111" }} />
                  </div>
                  <div style={{ marginTop: 8, fontSize: 12, opacity: 0.75 }}>
                    Rek: {Math.round(DEFAULT_BUDGET_SPLIT[c] * 100)}% av nettolön
                  </div>
                </div>
              );
            })}
          </div>

          <hr style={{ margin: "16px 0", border: 0, borderTop: "1px solid #eee" }} />

          <details>
            <summary style={{ cursor: "pointer", fontWeight: 700 }}>Inlärda regler (mappings)</summary>
            <p style={{ opacity: 0.75, marginTop: 8 }}>
              När du ändrar kategori på en transaktion sparas ett nyckelord. Nästa gång matchar det automatiskt.
            </p>
            {state.mappings.length === 0 ? (
              <p style={{ opacity: 0.7 }}>Inga än.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {state.mappings.slice(0, 20).map((m, i) => (
                  <li key={i} style={{ marginBottom: 6 }}>
                    <code>{m.pattern}</code> → <b>{m.category}</b>
                  </li>
                ))}
              </ul>
            )}
          </details>

          <div style={{ marginTop: 16, padding: 12, border: "1px dashed #ddd", borderRadius: 12, opacity: 0.9 }}>
            <div style={{ fontWeight: 800 }}>AI senare?</div>
            <div style={{ fontSize: 13, opacity: 0.8, marginTop: 4 }}>
              När du vill lägga till API-läge: vi ersätter <code>classify()</code> med en server-route som frågar en modell.
              Men vi väntar tills appen bevisat att den behövs. Skeptiskt, men rättvist.
            </div>
          </div>
        </div>
      </section>

      <footer style={{ marginTop: 18, opacity: 0.7, fontSize: 12 }}>
        All data sparas lokalt i din webbläsare (LocalStorage). Byter du dator/webbläsare → datan följer inte med.
      </footer>
    </div>
  );
}

function KPI({ title, value }: { title: string; value: string }) {
  return (
    <div style={{ padding: "8px 10px", border: "1px solid #eee", borderRadius: 12, minWidth: 120 }}>
      <div style={{ fontSize: 12, opacity: 0.7 }}>{title}</div>
      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>{value}</div>
    </div>
  );
}

function card(): React.CSSProperties {
  return { border: "1px solid #eaeaea", borderRadius: 16, padding: 16, background: "#fff" };
}
function label(): React.CSSProperties {
  return { display: "block", fontSize: 12, opacity: 0.75, marginBottom: 6 };
}
function input(): React.CSSProperties {
  return {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 12,
    border: "1px solid #ddd",
    outline: "none",
  };
}
function btn(kind: "normal" | "danger" = "normal"): React.CSSProperties {
  return {
    padding: "10px 12px",
    borderRadius: 12,
    border: "1px solid #ddd",
    background: kind === "danger" ? "#111" : "#fff",
    color: kind === "danger" ? "#fff" : "#111",
    cursor: "pointer",
    fontWeight: 700,
  };
}
function iconBtn(): React.CSSProperties {
  return {
    width: 38,
    height: 38,
    borderRadius: 12,
    border: "1px solid #ddd",
    background: "#fff",
    cursor: "pointer",
    fontWeight: 800,
  };
}
