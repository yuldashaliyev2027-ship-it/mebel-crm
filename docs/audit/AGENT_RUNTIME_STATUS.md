# Agentlar holati (har biri)

Holatlar: NOT_CONFIGURED, CONFIGURED, MOCK_ONLY, READY_FOR_TEST, READY, RUNNING, BLOCKED, FAILED, DISABLED (`lib/agency/status.ts`).
Hozir haqiqiy AI provider ulanmagan (`PROVIDER_NOT_CONFIGURED`) — pullik API chaqirilmagan.

| # | Agent | Ijro | Hozirgi holat | Mock kampaniyada | Real rejimda |
|---|---|---|---|---|---|
| 01 | CEO | Server kodi (rejalash, QC, xulosa) | READY | 6 agentga taqsimladi, QC qildi, yakuniy xulosada sintetik sonini aytdi | Ishlaydi (LLM kerak emas) |
| 02 | Content | LLM | READY_FOR_TEST | Strategiya (SINTETIK) → DONE | Provider yo'q → prompt paketi, BLOCKED |
| 03 | Copywriter | LLM | READY_FOR_TEST | A/B matn (SINTETIK) → Boss tasdig'i (APPROVAL) | Shunday |
| 04 | SMM | LLM | READY_FOR_TEST | 7 kunlik kalendar (SINTETIK), Copywriter tasdiqlangach | Shunday |
| 05 | SEO | LLM | READY_FOR_TEST | Kalit so'zlar (SINTETIK) → DONE | Shunday |
| 06 | Targetolog | LLM | READY_FOR_TEST | Reklama rejasi (SINTETIK), budjet summasi YO'Q, akkauntda hech narsa yoqilmaydi → APPROVAL | Shunday |
| 07 | Analyst | Server kodi (CRM hisob) | READY | Haqiqiy CRM KPI (TEST kontekstida) | Haqiqiy CRM: sof 700 000, TEST yo'q |

Workflow testlari (`tests/integration/agency-campaign.test.ts`, 14/14 PASS): kampaniya, takroriy so'rov, Boss tasdig'i bosqichlari, audit (5 ta `llm.call`, hammasi synthetic, usd 0), tashqi amal bajarilmagan, ichki 800k o'tadi, tasdiqlanmagan narx bloklanadi (1 urinish), timeout+backoff, 503→dead-letter, 2 parallel ishchi (takror yo'q), lease tiklash, eski lease rad etiladi, bekor qilish, real=prompt paketi.
