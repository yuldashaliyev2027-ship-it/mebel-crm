# Graph Report - mebel-crm-ibrat-os  (2026-12-22)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1178 nodes · 3599 edges · 47 communities (43 shown, 4 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 15 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `2f1206f2`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- lidlar / leads / LeadBoard
- buyurtmalar / OrderForm / orders
- integratsiyalar / meta / CopyField
- katalog / catalog / ProductForm
- package / eslint.config
- agency / content
- workflows / db-backup / backup
- zavod / production / ProductionBoard
- demo / ui-e2e / snapshot
- pul / sections / FinanceForms
- jamoa / permissions / PermissionPicker
- agentlik / session / server
- agency / providers / sdk
- agentlik / agents / server
- agency / runner / guard
- agency / kpi / analyst
- agency / status / agents
- pul / money / PaymentPanel
- agency / qc / ceo
- agency / tg-business / period
- yetkazish / DeliveryCard / VehicleForm
- dashboard / charts
- agency / deploy-guard / middleware
- in / telegram
- sozlamalar / Forms / settings
- dashboard / period / period-panel
- tsconfig
- agency / reports / ids
- buyurtmalar / FactoryPicker / TelegramLink
- agency / telegram-admin / telegram
- agency / integrations / providers
- hisobot / format
- db / gen_down
- integration / agency-campaign / runner
- kontent
- hisobot
- agency / retry / sheets
- supabase / admin / meta
- BackButton / Sidebar
- kirish
- agency / payload
- db / backup-restore-test
- parol
- demo / setup-local
- supabase / run_local
- postcss.config
- vercel

## God Nodes (most connected - your core abstractions)
1. `createClient()` - 158 edges
2. `requirePerm()` - 121 edges
3. `next` - 94 edges
4. `can()` - 59 edges
5. `formatSum()` - 50 edges
6. `react` - 39 edges
7. `requireAnyPerm()` - 35 edges
8. `formatPhone()` - 32 edges
9. `formatDateTime()` - 27 edges
10. `tryCreateAdminClient()` - 24 edges

## Surprising Connections (you probably didn't know these)
- `row()` --indirect_call--> `csvEscape()`  [INFERRED]
  app/(app)/pul/eksport/route.ts → lib/catalog.ts
- `drain()` --calls--> `processQueue()`  [EXTRACTED]
  tests/integration/agency-campaign.test.ts → lib/agency/runner.ts
- `add()` --calls--> `createClient()`  [EXTRACTED]
  app/(app)/katalog/ProductForm.tsx → lib/supabase/client.ts
- `OrdersPage()` --calls--> `formatSum()`  [EXTRACTED]
  app/(app)/buyurtmalar/page.tsx → lib/format.ts
- `OrdersPage()` --calls--> `createClient()`  [EXTRACTED]
  app/(app)/buyurtmalar/page.tsx → lib/supabase/server.ts

## Import Cycles
- None detected.

## Communities (47 total, 4 thin omitted)

### Community 0 - "lidlar / leads / LeadBoard"
Cohesion: 0.06
Nodes (67): OrdersPage(), addLeadNote(), checkDuplicate(), createLead(), Duplicate, LeadFormState, loseLead(), moveLead() (+59 more)

### Community 1 - "buyurtmalar / OrderForm / orders"
Cohesion: 0.07
Nodes (42): saveOrder(), setOrderStatus(), loadOrderFormData(), CONFIRM, EditOrderPage(), CatalogProduct, MoneyInput(), newRow() (+34 more)

### Community 2 - "integratsiyalar / meta / CopyField"
Cohesion: 0.08
Nodes (49): GET(), Job, LeadgenChange, maxDuration, Payload, POST(), processLeads(), connectFbPage() (+41 more)

### Community 3 - "katalog / catalog / ProductForm"
Cohesion: 0.08
Nodes (45): dbError(), friendly(), importProductsCsv(), MOVE_OK, stockMove(), StockState, stockTransfer(), GET() (+37 more)

### Community 4 - "package / eslint.config"
Cohesion: 0.05
Nodes (43): compat, config, dependencies, @anthropic-ai/sdk@^1.23.0, next@^15.1.3, react@^19.0.0, react-dom@^19.0.0, server-only@^0.0.1 (+35 more)

### Community 5 - "agency / content"
Cohesion: 0.13
Nodes (37): advanceAction(), approveContentAction(), back(), bossFactAction(), createPlanAction(), decide(), fillTemplateAction(), isIso() (+29 more)

### Community 6 - "workflows / db-backup / backup"
Cohesion: 0.05
Nodes (39): env, runs-on, services, steps, timeout-minutes, concurrency, cancel-in-progress, group (+31 more)

### Community 7 - "zavod / production / ProductionBoard"
Cohesion: 0.12
Nodes (32): fmt(), ProductionPanel(), submit(), KEYS, setFactoryDue(), setStage(), ProductionPage(), BoardOrder (+24 more)

### Community 8 - "demo / ui-e2e / snapshot"
Cohesion: 0.06
Nodes (23): { chromium }, clean(), click(), { execFileSync }, flash(), { chromium }, path, res (+15 more)

### Community 9 - "pul / sections / FinanceForms"
Cohesion: 0.14
Nodes (34): sum(), Account, AccountRowForm(), BudgetForm(), CategoryForm(), NewAccountForm(), Result(), TransferForm() (+26 more)

### Community 10 - "jamoa / permissions / PermissionPicker"
Cohesion: 0.12
Nodes (26): createMember(), CreateMemberState, KNOWN, readPermissions(), resetMemberPassword(), ROLES, setMemberActive(), tempPassword() (+18 more)

### Community 11 - "agentlik / session / server"
Cohesion: 0.14
Nodes (31): AGENT_KIND, approveExternalAction(), approveTaskAction(), back(), cancelTaskAction(), createTaskAction(), decideExternal(), decideTask() (+23 more)

### Community 12 - "agency / providers / sdk"
Cohesion: 0.11
Nodes (26): anthropicComplete(), complete(), CompletionRequest, CompletionResult, DEFAULT_MODEL, Env, envPrice(), FALLBACK_PRICE (+18 more)

### Community 13 - "agentlik / agents / server"
Cohesion: 0.13
Nodes (24): dynamic, KIND, plain(), Reports(), AgencyLog(), dynamic, dynamic, T (+16 more)

### Community 14 - "agency / runner / guard"
Cohesion: 0.11
Nodes (26): assertExternalAllowed(), assertPaidAllowed(), assertSheetWritable(), EXTERNAL_KINDS, ExternalKind, GuardError, isWritableSheet(), fmtKpi() (+18 more)

### Community 15 - "agency / kpi / analyst"
Cohesion: 0.09
Nodes (25): AnalystReport, analyzeRow(), buildReport(), CashRow, CashTotals, computeKpi(), DataStatus, div() (+17 more)

### Community 16 - "agency / status / agents"
Cohesion: 0.15
Nodes (22): AgentPage(), dynamic, AgencyHome(), dynamic, KIND_OPTIONS, AgentStateBadge(), pct(), som() (+14 more)

### Community 17 - "pul / money / PaymentPanel"
Cohesion: 0.13
Nodes (21): PaymentPanel(), cancel(), submit(), ACCOUNT_KINDS, addPayment(), FinState, METHODS, PaymentInput (+13 more)

### Community 18 - "agency / qc / ceo"
Cohesion: 0.13
Nodes (25): bossFacts(), classify(), CommandKind, KEYWORDS, Plan, plan(), PlannedStep, QcResult (+17 more)

### Community 19 - "agency / tg-business / period"
Cohesion: 0.15
Nodes (22): BUSINESS_COMMANDS, BUSINESS_MENU, businessCommand(), fail(), Cash, count(), Crm, fmtDebts() (+14 more)

### Community 20 - "yetkazish / DeliveryCard / VehicleForm"
Cohesion: 0.18
Nodes (18): POST(), scheduleDelivery(), updateDelivery(), VehicleState, DeliveryCard(), deliver(), run(), DeliveryRow (+10 more)

### Community 21 - "dashboard / charts"
Cohesion: 0.17
Nodes (19): AreaChart(), Columns(), compact(), Donut(), HBars(), PALETTE, Ring(), BottomTile() (+11 more)

### Community 22 - "agency / deploy-guard / middleware"
Cohesion: 0.14
Nodes (17): ProviderStatus, assertDeploymentAllowed(), DeployEnv, deployEnv(), DeploymentBlockedError, DeploymentGuard, deploymentGuard(), Env (+9 more)

### Community 23 - "in / telegram"
Cohesion: 0.12
Nodes (16): BUDGET, EXTERNAL, ExtItem, FIRST, LAST, NAME, PHONE, POST() (+8 more)

### Community 24 - "sozlamalar / Forms / settings"
Cohesion: 0.22
Nodes (18): ownerCtx(), saveCompany(), saveLists(), saveSales(), SettingsState, CompanyForm(), fmt(), ListsForm() (+10 more)

### Community 25 - "dashboard / period / period-panel"
Cohesion: 0.20
Nodes (15): Cash, daysBetween(), delta(), fmt(), M, PeriodPanel(), addDays(), isIsoDate() (+7 more)

### Community 26 - "tsconfig"
Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib (+11 more)

### Community 27 - "agency / reports / ids"
Cohesion: 0.22
Nodes (15): GET(), maxDuration, GET(), maxDuration, tashkentDate(), addDays(), buildAgencyReport(), h() (+7 more)

### Community 28 - "buyurtmalar / FactoryPicker / TelegramLink"
Cohesion: 0.17
Nodes (15): setOrderFactory(), FactoryPicker(), OrderPage(), Row(), PaymentRow, StageEntry, StatusActions(), ProfilePage() (+7 more)

### Community 29 - "agency / telegram-admin / telegram"
Cohesion: 0.22
Nodes (13): customerKeyboard, esc(), POST(), replyStatus(), Update, Admin, COMMANDS, findAdmin() (+5 more)

### Community 30 - "agency / integrations / providers"
Cohesion: 0.21
Nodes (13): badge, dynamic, Integrations(), label, usd(), Env, has(), Integration (+5 more)

### Community 31 - "hisobot / format"
Cohesion: 0.19
Nodes (11): ACTION, ENTITY, LogPage(), isDate(), LogisticsReportPage(), pct(), Report, Row (+3 more)

### Community 32 - "db / gen_down"
Cohesion: 0.25
Nodes (7): down_0042(), down_0043(), extract(), fin_0023(), guarded(), last_def(), read()

### Community 33 - "integration / agency-campaign / runner"
Cohesion: 0.20
Nodes (9): idempotencyKey(), createFromCommand(), CrmMetrics, taskEnvironment(), drain(), kids(), LOCAL, Row (+1 more)

### Community 34 - "kontent"
Cohesion: 0.24
Nodes (6): ContentFactory(), dynamic, Row, tashkentToday(), btnGreen, StageBadge()

### Community 35 - "hisobot"
Cohesion: 0.33
Nodes (9): formatMinutes(), MONTHS, pct(), Report, ReportPage(), Section(), shiftMonth(), Table() (+1 more)

### Community 36 - "agency / retry / sheets"
Cohesion: 0.42
Nodes (5): HttpError, isRetryable(), withRetry(), accessToken(), readRange()

### Community 37 - "supabase / admin / meta"
Cohesion: 0.36
Nodes (5): GET(), exchangeCode(), AdminAvailability, tryCreateAdminClient(), @supabase/supabase-js

### Community 38 - "BackButton / Sidebar"
Cohesion: 0.57
Nodes (5): AppLayout(), BackButton(), parentPath(), useGoBack(), Sidebar()

### Community 39 - "kirish"
Cohesion: 0.52
Nodes (5): authAction(), AuthState, signIn(), signUp(), LoginPage()

### Community 40 - "agency / payload"
Cohesion: 0.53
Nodes (5): classifyPayload(), isObj(), isPromptPackage(), Payload, PromptPackage

### Community 41 - "db / backup-restore-test"
Cohesion: 0.80
Nodes (5): crm_cs(), cs(), pay_cs(), psqlc(), backup-restore-test.sh script

### Community 42 - "parol"
Cohesion: 0.70
Nodes (3): changePassword(), PasswordState, ChangePasswordPage()

## Knowledge Gaps
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `next` connect `buyurtmalar / OrderForm / orders` to `lidlar / leads / LeadBoard`, `integratsiyalar / meta / CopyField`, `katalog / catalog / ProductForm`, `package / eslint.config`, `agency / content`, `zavod / production / ProductionBoard`, `pul / sections / FinanceForms`, `jamoa / permissions / PermissionPicker`, `agentlik / session / server`, `agentlik / agents / server`, `agency / status / agents`, `pul / money / PaymentPanel`, `yetkazish / DeliveryCard / VehicleForm`, `dashboard / charts`, `agency / deploy-guard / middleware`, `in / telegram`, `sozlamalar / Forms / settings`, `dashboard / period / period-panel`, `agency / reports / ids`, `buyurtmalar / FactoryPicker / TelegramLink`, `agency / telegram-admin / telegram`, `agency / integrations / providers`, `hisobot / format`, `kontent`, `hisobot`, `supabase / admin / meta`, `BackButton / Sidebar`, `kirish`, `parol`?**
  _High betweenness centrality (0.205) - this node is a cross-community bridge._
- **Should `lidlar / leads / LeadBoard` be split into smaller, more focused modules?**
  _Cohesion score 0.061366181410974247 - nodes in this community are weakly interconnected._
- **Why does `createClient()` connect `agentlik / session / server` to `lidlar / leads / LeadBoard`, `buyurtmalar / OrderForm / orders`, `integratsiyalar / meta / CopyField`, `katalog / catalog / ProductForm`, `agency / content`, `zavod / production / ProductionBoard`, `pul / sections / FinanceForms`, `jamoa / permissions / PermissionPicker`, `agentlik / agents / server`, `agency / status / agents`, `pul / money / PaymentPanel`, `yetkazish / DeliveryCard / VehicleForm`, `dashboard / charts`, `agency / deploy-guard / middleware`, `sozlamalar / Forms / settings`, `dashboard / period / period-panel`, `buyurtmalar / FactoryPicker / TelegramLink`, `agency / integrations / providers`, `hisobot / format`, `kontent`, `hisobot`, `kirish`, `parol`?**
  _High betweenness centrality (0.168) - this node is a cross-community bridge._
- **Should `buyurtmalar / OrderForm / orders` be split into smaller, more focused modules?**
  _Cohesion score 0.0671602326811211 - nodes in this community are weakly interconnected._
- **Why does `requirePerm()` connect `agentlik / session / server` to `lidlar / leads / LeadBoard`, `buyurtmalar / OrderForm / orders`, `integratsiyalar / meta / CopyField`, `katalog / catalog / ProductForm`, `agency / content`, `zavod / production / ProductionBoard`, `pul / sections / FinanceForms`, `jamoa / permissions / PermissionPicker`, `agentlik / agents / server`, `agency / status / agents`, `pul / money / PaymentPanel`, `yetkazish / DeliveryCard / VehicleForm`, `dashboard / charts`, `sozlamalar / Forms / settings`, `agency / integrations / providers`, `hisobot / format`, `kontent`, `hisobot`, `supabase / admin / meta`?**
  _High betweenness centrality (0.077) - this node is a cross-community bridge._
- **Should `integratsiyalar / meta / CopyField` be split into smaller, more focused modules?**
  _Cohesion score 0.07562008469449485 - nodes in this community are weakly interconnected._
- **Should `katalog / catalog / ProductForm` be split into smaller, more focused modules?**
  _Cohesion score 0.07894736842105263 - nodes in this community are weakly interconnected._