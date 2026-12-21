import { periodBounds } from "@/lib/period";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { csvEscape } from "@/lib/catalog";
import { KIND_LABEL, METHOD_LABEL, tashkentToday, type PaymentKind, type PaymentMethod } from "@/lib/money";

const isDate = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const row = (cells: unknown[]) => cells.map(csvEscape).join(",");

/** Moliyaviy eksport: tur=pnl — foyda va zarar; tur=cashflow — oylar; boshqa — to'lovlar jurnali */
export async function GET(req: Request) {
  const { member, company } = await requirePerm("money.view");
  const url = new URL(req.url);
  const today = tashkentToday();
  const from = isDate(url.searchParams.get("dan")) ? url.searchParams.get("dan")! : `${today.slice(0, 8)}01`;
  const to = isDate(url.searchParams.get("gacha")) ? url.searchParams.get("gacha")! : today;
  const tur = url.searchParams.get("tur") ?? "kassa";
  const supabase = await createClient();
  const lines: string[] = [];

  if ((tur === "pnl" || tur === "cashflow") && !can(member, "costs.view")) {
    return new Response("Ruxsat yo'q", { status: 403 });
  }

  if (tur === "pnl") {
    const { data, error } = await supabase.rpc("profit_loss", { p_company: company.id, p_from: from, p_to: to });
    if (error) return new Response(error.message, { status: 500 });
    const pl = data as Record<string, unknown> & { opex_by_category: { category: string; amount: number }[] };
    lines.push(row(["Ko'rsatkich", "Summa"]));
    lines.push(row(["Davr", `${from} — ${to}`]));
    lines.push(row(["Buyurtmalar soni", pl.orders]));
    lines.push(row(["Daromad", pl.revenue]));
    lines.push(row(["Zavod tannarxi", pl.cogs ?? "aniq emas"]));
    lines.push(row(["Yetkazish", pl.delivery]));
    lines.push(row(["Yalpi foyda", pl.gross_profit ?? "aniq emas"]));
    pl.opex_by_category.forEach((c) => lines.push(row([`Xarajat: ${c.category}`, c.amount])));
    lines.push(row(["Operatsion xarajatlar", pl.opex]));
    lines.push(row(["Sof foyda", pl.net_profit ?? "aniq emas"]));
    lines.push(row(["Tannarxi yo'q buyurtmalar", pl.missing_cost]));
  } else if (tur === "cashflow") {
    const { data, error } = await supabase.rpc("cash_flow", { p_company: company.id, p_from: from, p_to: to });
    if (error) return new Response(error.message, { status: 500 });
    const cf = data as { opening: number; closing: number; months: Record<string, number | string>[] };
    lines.push(row(["Oy", "Mijozlardan", "Boshqa kirim", "Qaytarildi", "Zavodlarga", "Yetkazish", "Xarajatlar", "Sof"]));
    lines.push(row(["Boshida", "", "", "", "", "", "", cf.opening]));
    cf.months.forEach((m) =>
      lines.push(row([m.month, m.customers_in, m.other_in, m.refunds, m.factory_out, m.delivery_out, m.opex_out, m.net])),
    );
    lines.push(row(["Oxirida", "", "", "", "", "", "", cf.closing]));
  } else {
    // Faqat REAL to'lovlar (TEST eksportga kirmaydi), yarim ochiq Asia/Tashkent oraliq, 1000 talik sahifalab — limitsiz
    const { fromIso, toIsoExclusive } = periodBounds(from, to);
    type Row = { paid_at: string; direction: string; kind: string; amount: number; method: string; note: string | null; voided_at: string | null; order: unknown; account: unknown; category: unknown; author: unknown };
    const data: Row[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data: chunk, error } = await supabase
        .from("payments")
        .select("paid_at, direction, kind, amount, method, note, voided_at, order:orders(number), account:money_accounts(name), category:expense_categories(name), author:members!created_by(full_name)")
        .eq("is_test", false)
        .gte("paid_at", fromIso)
        .lt("paid_at", toIsoExclusive)
        .order("paid_at")
        .order("id")
        .range(offset, offset + 999);
      if (error) return new Response(error.message, { status: 500 });
      data.push(...((chunk ?? []) as unknown as Row[]));
      if (!chunk || chunk.length < 1000) break;
    }
    const nm = (x: unknown, k: string) => ((Array.isArray(x) ? x[0] : x) as Record<string, string> | null)?.[k] ?? "";
    lines.push(row(["Sana", "Yo'nalish", "Tur", "Summa", "Usul", "Hisob", "Kategoriya", "Buyurtma", "Izoh", "Kiritdi", "Holat"]));
    (data ?? []).forEach((p) =>
      lines.push(
        row([
          new Date(new Date(p.paid_at).getTime() + 5 * 3_600_000).toISOString().slice(0, 16).replace("T", " "),
          p.direction === "in" ? "Kirim" : "Chiqim",
          KIND_LABEL[p.kind as PaymentKind],
          p.direction === "out" || p.kind === "refund" ? -p.amount : p.amount,
          METHOD_LABEL[p.method as PaymentMethod],
          nm(p.account, "name"),
          nm(p.category, "name"),
          nm(p.order, "number"),
          p.note,
          nm(p.author, "full_name"),
          p.voided_at ? "Bekor qilingan" : "",
        ]),
      ),
    );
  }

  return new Response("\uFEFF" + lines.join("\r\n") + "\r\n", {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${tur}-${from}-${to}.csv"`,
      "cache-control": "no-store",
    },
  });
}
