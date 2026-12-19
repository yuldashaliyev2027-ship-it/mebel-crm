-- 0016: lid manbasi matnida "ZAYD MARKET" → "Mebel Market"
-- (production bazaga 2026-12-19 da qo'llangan; repoga keyin qo'shildi)
do $$
begin
  execute replace(pg_get_functiondef('public.inbox_ingest_lead(text,text,text,text,text,text,bigint,jsonb)'::regprocedure),
                  'ZAYD MARKET', 'Mebel Market');
end $$;
