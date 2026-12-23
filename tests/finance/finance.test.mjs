import test from "node:test";
import assert from "node:assert/strict";
import { cashPeriod, cashSummary, moneyInput, readAll, validAmount, validDay } from "../../lib/finance.ts";

const payment = { order_id: "A", order: { is_test: false }, amount: 1000, direction: "in", kind: "advance", method: "card" };
const page = (data, count = data.length) => ({ data, count, error: null });
const id = r => r.id;

test("Toshkent yarim tuni va oxirgi millisekund", () => {
  const p = cashPeriod("2026-12-31", "2026-12-31");
  assert.equal(p.start, "2026-12-30T19:00:00.000Z");
  assert.equal(p.endExclusive, "2026-12-31T19:00:00.000Z");
  assert.ok(Date.parse("2026-12-31T23:59:59.999+05:00") < Date.parse(p.endExclusive));
});
test("noto‘g‘ri va teskari davr rad etiladi", () => {
  for (const s of ["2026-02-29", "2026-04-31", "2026-13-01", "0000-01-01", "", [], null]) assert.equal(validDay(s), false);
  assert.ok(validDay("2028-02-29"));
  assert.equal(cashPeriod("2026-12-23", "2026-12-22"), null);
});
test("minglik va million", () => {
  for (const input of ["1 500 000", "1,500,000", "1.500.000", "1,5 mln", "1.5M", "1 500 000"]) assert.equal(moneyInput(input), 1500000);
  assert.equal(moneyInput("1.500"), 1500);
  assert.equal(moneyInput("0,000001 mln"), 1);
});
test("xato summadan boshqa raqam yasalmaydi", () => {
  for (const s of ["-500", "3e4", "12x3", "", "5.00", "5.123,123", "9007199254740992"]) assert.equal(moneyInput(s), null);
  for (const x of ["123", Infinity, 0, 1.2, NaN, -1, Number.MAX_SAFE_INTEGER + 1]) assert.equal(validAmount(x), false);
});
test("1001 to‘lov 3 sahifadan olinadi, teng vaqtli yozuvlar yo‘qolmaydi", async () => {
  const all = Array.from({length:1001}, (_, i) => ({ ...payment, id: String(i), paid_at: "2026-12-23" }));
  let calls = 0;
  const result = await readAll(async (a,b) => { calls++; return page(all.slice(a,b+1), all.length); }, id);
  assert.equal(calls, 3);
  assert.equal(cashSummary(result).inTotal, 1001000);
});
test("server sahifani kichraytirsa ham yakun to‘liq", async () => {
  const rows = await readAll(async a => page([{id:String(a)}], 3), id);
  assert.equal(rows.length, 3);
  assert.deepEqual(await readAll(async () => page([]), id), []);
});
test("xatolik yoki bo‘sh sahifa chala jami chiqarmaydi", async () => {
  for (const fail of [() => page([],2), () => ({data:null,error:true,count:2}), () => { throw Error(); }]) {
    assert.equal(await readAll(async a => a ? fail() : page([{id:"1"}],2), id), null);
  }
});
test("takroriy yozuv yoki yozuvlar soni o‘zgarsa hisob rad etiladi", async () => {
  assert.equal(await readAll(async () => page([{id:"1"}],2), id), null);
  assert.equal(await readAll(async a => page([{id:String(a)}],2+a), id), null);
});
test("TEST ajratiladi, qaytarish va ijara chiqimga kiradi", () => {
  const x = cashSummary([payment, {...payment,order:[{is_test:true}]}, {...payment,kind:"refund",amount:125},
    {...payment,direction:"out",order_id:null,order:null,kind:"other",method:"cash",amount:20}]);
  assert.deepEqual([x.inTotal,x.outTotal,x.excluded,x.rows.length],[1000,145,1,3]);
  assert.deepEqual(x.byMethod.get("card"),{inn:1000,out:125});
});
test("ko‘rinmagan buyurtma yoki aniqlik chegarasidan yuqori summa jamlanmaydi", () => {
  assert.equal(cashSummary([{...payment,order:null}]),null);
  assert.equal(cashSummary([payment,{...payment,amount:Number.MAX_SAFE_INTEGER}]),null);
});
