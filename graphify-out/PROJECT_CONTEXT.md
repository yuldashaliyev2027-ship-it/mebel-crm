# mebel-crm-ibrat-os — loyiha konteksti (graphify)

Yaratildi: 2026-12-22 · kod commit: `2f1206f` · 1165 tugun, 183 fayl
Manba: graphify AST (lokal, AI'siz). Bu fayl kodning qisqa xaritasi; aniq javob uchun `graphify query/def/callers` ishlating.

## Asosiy markazlar (eng ko'p bog'langan)
- `createClient()` — lib/supabase/server.ts:L6 (158 bog')
- `requirePerm()` — lib/session.ts:L61 (121 bog')
- `next` — package.json:L18 (94 bog')
- `session.ts` — lib/session.ts:L1 (76 bog')
- `server.ts` — lib/supabase/server.ts:L1 (65 bog')
- `runner.ts` — lib/agency/runner.ts:L1 (64 bog')
- `can()` — lib/permissions.ts:L71 (59 bog')
- `leads.ts` — lib/leads.ts:L1 (51 bog')
- `formatSum()` — lib/format.ts:L19 (50 bog')
- `buyurtmalar/[id]/page.tsx` — app/(app)/buyurtmalar/[id]/page.tsx:L1 (46 bog')
- `agentlik/page.tsx` — app/(app)/agentlik/page.tsx:L1 (39 bog')
- `react` — package.json:L19 (39 bog')

## Bo'limlar (jamoalar)
- **lidlar / leads / LeadBoard** (95 tugun): app/(app)/lidlar/actions.ts, lib/leads.ts, app/(app)/lidlar/LeadBoard.tsx, app/(app)/lidlar/page.tsx
- **buyurtmalar / OrderForm / orders** (61 tugun): app/(app)/buyurtmalar/OrderForm.tsx, lib/orders.ts, app/(app)/zavodlar/[id]/page.tsx, app/(app)/buyurtmalar/yangi/page.tsx
- **integratsiyalar / meta / CopyField** (58 tugun): lib/meta.ts, app/(app)/integratsiyalar/actions.ts, app/api/meta/webhook/route.ts, app/(app)/integratsiyalar/page.tsx
- **katalog / catalog / ProductForm** (57 tugun): lib/catalog.ts, app/(app)/katalog/ProductForm.tsx, app/(app)/katalog/actions.ts, app/(app)/katalog/StockForms.tsx
- **package / eslint.config** (45 tugun): package.json, eslint.config.mjs
- **agency / content** (42 tugun): lib/agency/content.ts, app/(app)/agentlik/kontent/actions.ts, app/(app)/agentlik/kontent/[id]/page.tsx, tests/agency/content.test.ts
- **workflows / db-backup / backup** (42 tugun): .github/workflows/db-backup.yml, scripts/db/backup.sh, scripts/db/restore.sh
- **zavod / production / ProductionBoard** (41 tugun): lib/production.ts, app/(app)/ishlab-chiqarish/ProductionBoard.tsx, app/zavod/[token]/actions.ts, app/zavod/[token]/page.tsx
- **pul / sections / FinanceForms** (38 tugun): app/(app)/pul/sections.tsx, app/(app)/pul/FinanceForms.tsx, app/(app)/pul/page.tsx, lib/format.ts
- **demo / ui-e2e / snapshot** (37 tugun): scripts/demo/ui-e2e.cjs, scripts/demo/snapshot.cjs, scripts/demo/content-e2e.cjs, scripts/demo/interactive-e2e.cjs
- **jamoa / permissions / PermissionPicker** (36 tugun): app/(app)/jamoa/actions.ts, lib/permissions.ts, components/PermissionPicker.tsx, components/Sidebar.tsx
- **agentlik / session / server** (34 tugun): app/(app)/agentlik/actions.ts, app/(app)/pul/actions.ts, app/(app)/dashboard/actions.ts, app/chiqish/route.ts
- **agency / providers / sdk** (33 tugun): lib/agency/providers.ts, tests/agency/providers.test.ts, @anthropic-ai/sdk
- **agentlik / agents / server** (33 tugun): app/(app)/agentlik/_ui.tsx, app/(app)/agentlik/hisobotlar/page.tsx, app/(app)/agentlik/kampaniyalar/page.tsx, app/(app)/agentlik/jurnal/page.tsx
- **agency / runner / guard** (31 tugun): lib/agency/runner.ts, lib/agency/guard.ts, lib/agency/providers.ts, lib/agency/kpi.ts

## API yo'llari (12)
- app/(app)/katalog/eksport/route.ts
- app/(app)/pul/eksport/route.ts
- app/api/cron/agency/route.ts
- app/api/cron/daily/route.ts
- app/api/leads/in/[token]/route.ts
- app/api/meta/callback/route.ts
- app/api/meta/connect/route.ts
- app/api/meta/webhook/route.ts
- app/api/telegram/dispatch/route.ts
- app/api/telegram/setup/route.ts
- app/api/telegram/webhook/route.ts
- app/chiqish/route.ts

## Sahifalar (44)
- app/(app)/agentlik/agent/[code]/page.tsx
- app/(app)/agentlik/hisobotlar/page.tsx
- app/(app)/agentlik/integratsiyalar/page.tsx
- app/(app)/agentlik/jurnal/page.tsx
- app/(app)/agentlik/kampaniyalar/page.tsx
- app/(app)/agentlik/kontent/[id]/page.tsx
- app/(app)/agentlik/kontent/page.tsx
- app/(app)/agentlik/page.tsx
- app/(app)/agentlik/vazifa/[code]/page.tsx
- app/(app)/agentlik/vazifalar/page.tsx
- app/(app)/buyurtmalar/[id]/page.tsx
- app/(app)/buyurtmalar/[id]/tahrir/page.tsx
- app/(app)/buyurtmalar/page.tsx
- app/(app)/buyurtmalar/yangi/page.tsx
- app/(app)/dashboard/page.tsx
- app/(app)/hisobot/page.tsx
- app/(app)/integratsiyalar/page.tsx
- app/(app)/ishlab-chiqarish/page.tsx
- app/(app)/jamoa/[id]/page.tsx
- app/(app)/jamoa/page.tsx
- app/(app)/jamoa/yangi/page.tsx
- app/(app)/jurnal/page.tsx
- app/(app)/katalog/[id]/page.tsx
- app/(app)/katalog/ombor/page.tsx
- app/(app)/katalog/page.tsx
- app/(app)/lidlar/[id]/page.tsx
- app/(app)/lidlar/page.tsx
- app/(app)/lidlar/yangi/page.tsx
- app/(app)/mijozlar/[id]/page.tsx
- app/(app)/mijozlar/page.tsx
- app/(app)/page.tsx
- app/(app)/profil/page.tsx
- app/(app)/pul/page.tsx
- app/(app)/sozlamalar/page.tsx
- app/(app)/yetkazish/hisobot/page.tsx
- app/(app)/yetkazish/page.tsx
- app/(app)/yetkazish/transport/page.tsx
- app/(app)/zavodlar/[id]/page.tsx
- app/(app)/zavodlar/page.tsx
- app/(app)/zavodlar/yangi/page.tsx

## Testlar (13 fayl)
- supabase/tests/run_local.sh
- tests/agency/analyst.test.ts
- tests/agency/cash.test.ts
- tests/agency/content.test.ts
- tests/agency/deploy-guard.test.ts
- tests/agency/integrations.test.ts
- tests/agency/period.test.ts
- tests/agency/providers.test.ts
- tests/agency/qc.test.ts
- tests/agency/status.test.ts
- tests/agency/tg-business.test.ts
- tests/integration/agency-campaign.test.ts
- tests/integration/tg-business.test.ts

## Agent uchun qoida
1. Avval shu faylni o'qing, keyin kerakli faylni oching. Butun repo'ni o'qimang.
2. Savol: `graphify query "..." --budget 1500`; ta'rif: `graphify def NOM`; kim chaqiradi: `graphify callers NOM`.
3. Kod o'zgarsa: `scripts/refresh.sh` (AI'siz, bir necha soniya).
4. Foydali javobni saqlang: `graphify save-result --question ... --answer ... --outcome useful`.
