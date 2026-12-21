// Pul bo'limining 3-bosqich bo'limlari (server). Hammasi money.view + costs.view talab qiladi (bazada ham tekshiriladi).
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDate, formatDateTime, formatSum } from "@/lib/format";
import { ACCOUNT_KIND_LABEL, tashkentToday, type AccountKind } from "@/lib/money";
import { AccountRowForm, BudgetForm, CategoryForm, NewAccountForm, TransferForm, VoidTransferButton } from "./FinanceForms";

const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

function Kpi({ label, value, tone = "", hint }: { label: string; value: string; tone?: string; hint?: string }) {
  return (
    <div className="card">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-xl font-bold ${tone}`}>{value}</div>
      {hint && <div className="text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

function PeriodForm({ tab, from, to }: { tab: string; from: string; to: string }) {
  return (
    <form className="card flex flex-wrap items-end gap-2" action="/pul">
      <input type="hidden" name="tab" value={tab} />
      <label className="text-sm">
        <span className="text-xs text-slate-500">Dan</span>
        <input type="date" name="dan" defaultValue={from} className="input" />
      </label>
      <label className="text-sm">
        <span className="text-xs text-slate-500">Gacha</span>
        <input type="date" name="gacha" defaultValue={to} className="input" />
      </label>
      <button className="btn-ghost">Ko&apos;rsatish</button>
      <a href={`/pul/eksport?tur=${tab}&dan=${from}&gacha=${to}`} className="btn-ghost">CSV</a>
    </form>
  );
}

function Err({ msg }: { msg?: string }) {
  return msg ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{msg}</p> : null;
}

// ---------------------------------------------------------------------
export async function AccountsSection({ supabase, companyId, canEdit }: { supabase: SupabaseClient; companyId: string; canEdit: boolean }) {
  const [{ data: balances, error }, { data: accounts }, { data: transfers }] = await Promise.all([
    supabase.rpc("account_balances", { p_company: companyId }),
    supabase.from("money_accounts").select("id, name, kind, opening_balance, is_active").order("sort").order("created_at"),
    supabase
      .from("account_transfers")
      .select("id, from_account, to_account, amount, transferred_at, note, voided_at, void_reason")
      .order("transferred_at", { ascending: false })
      .limit(30),
  ]);
  type B = { account_id: string; name: string; kind: AccountKind; is_active: boolean; opening: number; inflow: number; outflow: number; transfers_net: number; balance: number };
  const list = (balances ?? []) as B[];
  const total = list.reduce((s, b) => s + b.balance, 0);
  const name = new Map((accounts ?? []).map((a) => [a.id, a.name]));
  const active = (accounts ?? []).filter((a) => a.is_active);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <Err msg={error?.message} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Kpi label="Jami pul (hamma hisoblar)" value={formatSum(total)} tone={total < 0 ? "text-rose-700" : ""} />
          {list
            .filter((b) => b.is_active)
            .slice(0, 2)
            .map((b) => (
              <Kpi key={b.account_id} label={b.name} value={formatSum(b.balance)} tone={b.balance < 0 ? "text-rose-700" : ""} />
            ))}
        </div>
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">Hisob</th>
                <th className="px-4 py-2 text-right">Boshida</th>
                <th className="px-4 py-2 text-right">Kirim</th>
                <th className="px-4 py-2 text-right">Chiqim</th>
                <th className="px-4 py-2 text-right">O&apos;tkazma</th>
                <th className="px-4 py-2 text-right">Qoldiq</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((b) => (
                <tr key={b.account_id} className={b.is_active ? "" : "text-slate-400"}>
                  <td className="px-4 py-2">
                    <div className="font-medium">{b.name}</div>
                    <div className="text-xs text-slate-500">{ACCOUNT_KIND_LABEL[b.kind]}{b.is_active ? "" : " · yopilgan"}</div>
                  </td>
                  <td className="px-4 py-2 text-right">{formatSum(b.opening)}</td>
                  <td className="px-4 py-2 text-right text-emerald-700">+{formatSum(b.inflow)}</td>
                  <td className="px-4 py-2 text-right text-rose-700">−{formatSum(b.outflow)}</td>
                  <td className="px-4 py-2 text-right">{b.transfers_net ? (b.transfers_net > 0 ? "+" : "−") + formatSum(Math.abs(b.transfers_net)) : "—"}</td>
                  <td className={`px-4 py-2 text-right font-semibold ${b.balance < 0 ? "text-rose-700" : ""}`}>{formatSum(b.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">
          Qoldiq manfiy bo&apos;lsa — boshlang&apos;ich qoldiq kiritilmagan yoki to&apos;lov noto&apos;g&apos;ri hisobga yozilgan. Real kassadagi pul bilan solishtirib turing.
        </p>

        {(transfers?.length ?? 0) > 0 && (
          <section className="card overflow-x-auto p-0">
            <h2 className="border-b border-slate-100 px-4 py-2 font-semibold">O&apos;tkazmalar</h2>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {transfers!.map((t) => (
                  <tr key={t.id} className={t.voided_at ? "text-slate-400 line-through" : ""}>
                    <td className="whitespace-nowrap px-4 py-2 text-slate-500">{formatDateTime(t.transferred_at)}</td>
                    <td className="px-4 py-2">
                      {name.get(t.from_account)} → {name.get(t.to_account)}
                      {t.note && <div className="text-xs text-slate-500">{t.note}</div>}
                      {t.void_reason && <div className="text-xs no-underline">Bekor: {t.void_reason}</div>}
                    </td>
                    <td className="px-4 py-2 text-right">{formatSum(t.amount)}</td>
                    <td className="px-4 py-2 text-right">{canEdit && !t.voided_at && <VoidTransferButton id={t.id} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {canEdit && (
          <section className="card space-y-3">
            <h2 className="font-semibold">Hisoblarni sozlash</h2>
            {(accounts ?? []).map((a) => (
              <AccountRowForm key={a.id} account={a} />
            ))}
            <div className="border-t border-slate-100 pt-3">
              <NewAccountForm />
            </div>
          </section>
        )}
      </div>

      {canEdit && active.length > 1 && (
        <aside className="card h-fit space-y-2">
          <h2 className="font-semibold">Hisobdan hisobga o&apos;tkazish</h2>
          <p className="text-xs text-slate-500">Masalan: kassadagi naqdni bankka topshirish. Daromad yoki xarajat emas.</p>
          <TransferForm accounts={active} />
        </aside>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
type CF = {
  opening: number;
  closing: number;
  net: number;
  months: { month: string; customers_in: number; other_in: number; refunds: number; factory_out: number; delivery_out: number; opex_out: number; net: number }[];
  opex_by_category: { category: string; amount: number }[];
};

export async function CashFlowSection({ supabase, companyId, from, to }: { supabase: SupabaseClient; companyId: string; from: string; to: string }) {
  const { data, error } = await supabase.rpc("cash_flow", { p_company: companyId, p_from: from, p_to: to });
  const cf = data as CF | null;
  return (
    <div className="space-y-4">
      <PeriodForm tab="cashflow" from={from} to={to} />
      <Err msg={error?.message} />
      {cf && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Kpi label={`Boshida (${formatDate(from)})`} value={formatSum(cf.opening)} />
            <Kpi label="Sof pul oqimi" value={(cf.net >= 0 ? "+" : "−") + formatSum(Math.abs(cf.net))} tone={cf.net >= 0 ? "text-emerald-700" : "text-rose-700"} />
            <Kpi label={`Oxirida (${formatDate(to)})`} value={formatSum(cf.closing)} />
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2">Oy</th>
                  <th className="px-4 py-2 text-right">Mijozlardan</th>
                  <th className="px-4 py-2 text-right">Qaytarildi</th>
                  <th className="px-4 py-2 text-right">Zavodlarga</th>
                  <th className="px-4 py-2 text-right">Yetkazish</th>
                  <th className="px-4 py-2 text-right">Xarajatlar</th>
                  <th className="px-4 py-2 text-right">Sof</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cf.months.map((m) => (
                  <tr key={m.month}>
                    <td className="px-4 py-2">{monthLabel(m.month)}</td>
                    <td className="px-4 py-2 text-right text-emerald-700">{formatSum(m.customers_in + m.other_in)}</td>
                    <td className="px-4 py-2 text-right">{m.refunds ? "−" + formatSum(m.refunds) : "—"}</td>
                    <td className="px-4 py-2 text-right">−{formatSum(m.factory_out)}</td>
                    <td className="px-4 py-2 text-right">{m.delivery_out ? "−" + formatSum(m.delivery_out) : "—"}</td>
                    <td className="px-4 py-2 text-right">−{formatSum(m.opex_out)}</td>
                    <td className={`px-4 py-2 text-right font-semibold ${m.net >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                      {(m.net >= 0 ? "+" : "−") + formatSum(Math.abs(m.net))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!cf.months.length && <p className="p-4 text-sm text-slate-500">Bu davrda pul harakati yo&apos;q.</p>}
          </div>
          {cf.opex_by_category.length > 0 && (
            <section className="card text-sm">
              <h2 className="mb-2 font-semibold">Xarajatlar kategoriya bo&apos;yicha</h2>
              {cf.opex_by_category.map((c) => (
                <p key={c.category} className="flex justify-between py-0.5">
                  <span>{c.category}</span>
                  <span>{formatSum(c.amount)}</span>
                </p>
              ))}
            </section>
          )}
          <p className="text-xs text-slate-500">Cash Flow — haqiqatda kassaga kirgan va chiqqan pul. Foyda emas: foydani P&amp;L ko&apos;rsatadi.</p>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
type PL = {
  orders: number;
  revenue: number;
  cogs: number | null;
  cogs_known: number;
  delivery: number;
  gross_profit: number | null;
  gross_margin: number | null;
  opex: number;
  opex_by_category: { category: string; amount: number }[];
  net_profit: number | null;
  missing_cost: number;
  missing_orders: { order_id: string; number: string }[];
};

export async function PnlSection({ supabase, companyId, from, to }: { supabase: SupabaseClient; companyId: string; from: string; to: string }) {
  const { data, error } = await supabase.rpc("profit_loss", { p_company: companyId, p_from: from, p_to: to });
  const pl = data as PL | null;
  const unknown = "aniq emas";
  const row = (label: string, v: number | null, opts: { minus?: boolean; bold?: boolean; tone?: string } = {}) => (
    <tr className={opts.bold ? "font-semibold" : ""}>
      <td className="px-4 py-2">{label}</td>
      <td className={`px-4 py-2 text-right ${opts.tone ?? ""}`}>{v === null ? <span className="text-amber-700">{unknown}</span> : (opts.minus ? "−" : "") + formatSum(v)}</td>
    </tr>
  );
  return (
    <div className="space-y-4">
      <PeriodForm tab="pnl" from={from} to={to} />
      <Err msg={error?.message} />
      {pl && (
        <>
          {pl.missing_cost > 0 && (
            <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {pl.missing_cost} ta topshirilgan buyurtmada zavod narxi kiritilmagan — foyda ishonchli emas, shuning uchun ko&apos;rsatilmadi:{" "}
              {pl.missing_orders.map((o, i) => (
                <span key={o.order_id}>
                  {i > 0 && ", "}
                  <Link href={`/buyurtmalar/${o.order_id}`} className="underline">{o.number}</Link>
                </span>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <Kpi label="Daromad (topshirilgan)" value={formatSum(pl.revenue)} hint={`${pl.orders} ta buyurtma`} />
            <Kpi label="Yalpi foyda" value={pl.gross_profit === null ? unknown : formatSum(pl.gross_profit)} hint={pl.gross_margin !== null ? `marja ${pl.gross_margin}%` : undefined} tone={pl.gross_profit === null ? "text-amber-700" : ""} />
            <Kpi
              label="Sof foyda"
              value={pl.net_profit === null ? unknown : formatSum(pl.net_profit)}
              tone={pl.net_profit === null ? "text-amber-700" : pl.net_profit >= 0 ? "text-emerald-700" : "text-rose-700"}
            />
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {row("Sotuv daromadi (chegirmadan keyin)", pl.revenue, { bold: true })}
                {row("Zavod tannarxi", pl.cogs, { minus: true })}
                {row("Yetkazish xarajati", pl.delivery, { minus: true })}
                {row("Yalpi foyda", pl.gross_profit, { bold: true })}
                {pl.opex_by_category.map((c) => (
                  <tr key={c.category}>
                    <td className="px-4 py-2 pl-8 text-slate-600">{c.category}</td>
                    <td className="px-4 py-2 text-right text-slate-600">−{formatSum(c.amount)}</td>
                  </tr>
                ))}
                {row("Operatsion xarajatlar jami", pl.opex, { minus: true })}
                {row("Sof foyda", pl.net_profit, { bold: true, tone: pl.net_profit !== null && pl.net_profit < 0 ? "text-rose-700" : "" })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">
            Daromad mebel mijozga topshirilgan kuni tan olinadi (avans daromad emas). Xarajatlar — shu davrda to&apos;langan buyurtmasiz chiqimlar.
          </p>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
export async function BudgetSection({ supabase, companyId, month, canEdit }: { supabase: SupabaseClient; companyId: string; month: string; canEdit: boolean }) {
  const { data, error } = await supabase.rpc("budget_vs_actual", { p_company: companyId, p_month: month });
  const rows = (data ?? []) as { category_id: string; category: string; budget: number | null; actual: number; remaining: number | null }[];
  const totalBudget = rows.reduce((s, r) => s + (r.budget ?? 0), 0);
  const totalActual = rows.reduce((s, r) => s + r.actual, 0);
  const ym = month.slice(0, 7);
  const shift = (d: number) => {
    const [y, m] = ym.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + d, 1));
    return dt.toISOString().slice(0, 7);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/pul?tab=budjet&oy=${shift(-1)}`} className="btn-ghost">←</Link>
        <h2 className="text-lg font-semibold">{monthLabel(ym)}</h2>
        <Link href={`/pul?tab=budjet&oy=${shift(1)}`} className="btn-ghost">→</Link>
        {ym !== tashkentToday().slice(0, 7) && <Link href="/pul?tab=budjet" className="text-sm text-brand-600 hover:underline">shu oy</Link>}
      </div>
      <Err msg={error?.message} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Budjet" value={formatSum(totalBudget)} />
        <Kpi label="Sarflandi" value={formatSum(totalActual)} tone={totalBudget && totalActual > totalBudget ? "text-rose-700" : ""} />
        <Kpi label="Qoldi" value={formatSum(totalBudget - totalActual)} tone={totalBudget - totalActual < 0 ? "text-rose-700" : "text-emerald-700"} />
      </div>
      {canEdit ? (
        <BudgetForm key={month} month={month} rows={rows} />
      ) : (
        <div className="card text-sm">
          {rows.map((r) => (
            <p key={r.category_id} className="flex justify-between py-0.5">
              <span>{r.category}</span>
              <span>{formatSum(r.actual)} / {r.budget ? formatSum(r.budget) : "—"}</span>
            </p>
          ))}
        </div>
      )}
      {canEdit && (
        <div className="card space-y-2">
          <h3 className="text-sm font-semibold">Xarajat kategoriyasi qo&apos;shish</h3>
          <CategoryForm />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
export async function PayablesSection({ supabase, companyId }: { supabase: SupabaseClient; companyId: string }) {
  const { data, error } = await supabase.rpc("factory_payables", { p_company: companyId });
  const rows = (data ?? []) as { factory_id: string; factory: string; orders: number; payable_now: number; upcoming: number; paid: number; missing_cost: number; oldest_due: string | null }[];
  const now = rows.reduce((s, r) => s + r.payable_now, 0);
  const upcoming = rows.reduce((s, r) => s + r.upcoming, 0);
  const missing = rows.reduce((s, r) => s + r.missing_cost, 0);
  return (
    <div className="space-y-3">
      <Err msg={error?.message} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Kpi label="Hozir to'lash kerak (tayyor mahsulot)" value={formatSum(now)} tone="text-rose-700" />
        <Kpi label="Kelgusi majburiyat (ishlab chiqarishda)" value={formatSum(upcoming)} />
      </div>
      {missing > 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{missing} ta buyurtmada zavod narxi kiritilmagan — ular hisobga kirmadi.</p>
      )}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2">Zavod</th>
              <th className="px-4 py-2 text-right">Hozir</th>
              <th className="px-4 py-2 text-right">Kelgusi</th>
              <th className="px-4 py-2 text-right">To&apos;langan</th>
              <th className="px-4 py-2">Eng yaqin muddat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.factory_id}>
                <td className="px-4 py-2">
                  <Link href={`/zavodlar/${r.factory_id}`} className="font-medium hover:text-brand-600">{r.factory}</Link>
                  <div className="text-xs text-slate-500">{r.orders} ta buyurtma{r.missing_cost ? ` · ${r.missing_cost} ta narxsiz` : ""}</div>
                </td>
                <td className="px-4 py-2 text-right font-semibold text-rose-700">{r.payable_now ? formatSum(r.payable_now) : "—"}</td>
                <td className="px-4 py-2 text-right">{r.upcoming ? formatSum(r.upcoming) : "—"}</td>
                <td className="px-4 py-2 text-right text-slate-600">{formatSum(r.paid)}</td>
                <td className="px-4 py-2 text-slate-600">{r.oldest_due ? formatDate(r.oldest_due) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="p-4 text-sm text-slate-500">Zavodlarga qarz yo&apos;q.</p>}
      </div>
      <p className="text-xs text-slate-500">
        &quot;Hozir&quot; — zavod tayyorlab bergan, lekin to&apos;liq to&apos;lanmagan. &quot;Kelgusi&quot; — hali ishlab chiqarishda, tayyor bo&apos;lganda to&apos;lanadi.
        To&apos;lov buyurtma kartasidan kiritiladi.
      </p>
    </div>
  );
}
