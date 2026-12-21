import { test } from "node:test";
import assert from "node:assert/strict";
import { STAGES, nextStage, platformIssues, qcContent, catalogFacts, templateDraft, planDates, defaultFormat, PLATFORMS, PLATFORM_RULES } from "../../lib/agency/content.ts";

const full = (over: Record<string, unknown> = {}) => ({
  product: "Nomi: Divan Sofia", audience: "Yangi uy olgan oilalar", idea: "Xonada ko'rsatish", strategy: "Lid olish, CTA yozing",
  copy: "Divan Sofia. Batafsil uchun yozing.", script: "0-3 s hook, asosiy qism, CTA — yozing", design: "1080x1920, tabiiy yorug'lik", ...over,
});

test("12 bosqich tartibi: mahsulot → ... → analitika", () => {
  assert.equal(STAGES.length, 12);
  assert.equal(STAGES[0], "PRODUCT");
  assert.equal(nextStage("QC"), "APPROVAL");
  assert.equal(nextStage("APPROVAL"), "READY");
  assert.equal(nextStage("ANALYTICS"), null);
});

test("Platformaga moslash: limitlar, formatlar, ssenariy", () => {
  assert.deepEqual(platformIssues("instagram", "reels", full()), []);
  assert.ok(platformIssues("tiktok", "post", full()).some((i) => i.code === "FORMAT"));
  assert.ok(platformIssues("instagram", "post", full({ copy: "x".repeat(2201) })).some((i) => i.code === "TOO_LONG"));
  assert.ok(platformIssues("telegram", "post", full({ copy: "x".repeat(1100) })).some((i) => i.code === "TG_CAPTION"));
  assert.ok(platformIssues("tiktok", "video", full({ copy: "#a #b #c #d #e #f #g #h #i" })).some((i) => i.code === "HASHTAGS"));
  assert.ok(platformIssues("youtube", "shorts", full({ script: "" })).some((i) => i.code === "NO_SCRIPT"));
  for (const p of PLATFORMS) assert.ok(PLATFORM_RULES[p].formats.includes(defaultFormat(p)), p);
});

test("QC: tasdiqlanmagan narx/chegirma/da'vo bloklanadi, katalog narxi o'tadi", () => {
  const facts = catalogFacts({ base_price: 4500000, warranty_months: 12, name: "Divan" });
  assert.equal(qcContent({ platform: "instagram", format: "reels", data: full({ copy: "Divan — 4 500 000 so'm, 12 oy kafolat" }), facts, isTest: false }).pass, true);
  const bad = qcContent({ platform: "instagram", format: "reels", data: full({ copy: "Faqat 3 900 000 so'm! 20% chegirma, eng arzon" }), facts, isTest: false });
  assert.equal(bad.pass, false);
  const codes = bad.issues.map((i) => i.code);
  assert.ok(codes.includes("UNVERIFIED_PRICE") && codes.includes("UNVERIFIED_DISCOUNT") && codes.includes("UNVERIFIED_CLAIM"), codes.join());
  assert.ok(qcContent({ platform: "instagram", format: "reels", data: full({ copy: "Kafolat bor" }), facts: [], isTest: false }).issues.some((i) => i.code === "UNVERIFIED_CLAIM"));
  assert.ok(qcContent({ platform: "telegram", format: "post", data: { copy: "Matn" }, facts: [], isTest: false }).issues.some((i) => i.code === "MISSING"));
});

test("Shablon qoralama faqat katalog faktlaridan; narx yo'q bo'lsa narx yozilmaydi va QC o'tadi", () => {
  const p = { name: "Shkaf Nova", material: "LDSP", width_mm: 1800, height_mm: 2200, base_price: 0 };
  const copy = templateDraft("COPY", p, "telegram", "post");
  assert.doesNotMatch(copy, /so'm/);
  assert.match(templateDraft("PRODUCT", p, "telegram", "post"), /katalogda yo'q/);
  const data: Record<string, string> = {};
  for (const [s, k] of [["PRODUCT", "product"], ["AUDIENCE", "audience"], ["IDEA", "idea"], ["STRATEGY", "strategy"], ["COPY", "copy"], ["SCRIPT", "script"], ["DESIGN", "design"]] as const)
    data[k] = templateDraft(s, { ...p, base_price: 5200000, warranty_months: 0 }, "instagram", "reels");
  const r = qcContent({ platform: "instagram", format: "reels", data, facts: catalogFacts({ base_price: 5200000 }), isTest: false });
  assert.equal(r.pass, true, JSON.stringify(r.issues));
});

test("Kalendar: N kun, platformalar aylanma, oy o'tishi", () => {
  const d = planDates("2026-12-30", 3, ["instagram", "telegram"]);
  assert.deepEqual(d.map((x) => x.date), ["2026-12-30", "2026-12-31", "2027-01-01"]);
  assert.deepEqual(d.map((x) => x.platform), ["instagram", "telegram", "instagram"]);
  assert.equal(planDates("2026-12-01", 99, []).length, 31);
});
