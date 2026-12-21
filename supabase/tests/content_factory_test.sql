-- 0045: kontent fabrikasi — bosqichlar, QC, Boss tasdig'i, analitika manbasi, RLS, audit.
\set ON_ERROR_STOP 1
create or replace function _assert(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'XATO: %', msg; end if;
  raise notice 'OK: %', msg;
end $$;
create or replace function _fails(sql text, pat text, msg text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin execute sql; exception when others then ok := sqlerrm ilike '%' || pat || '%'; end;
  perform _assert(ok, msg);
end $$;
create or replace function as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
  execute 'set role authenticated';
end $$;
grant execute on function as_user(text), _assert(boolean, text), _fails(text, text, text) to authenticated;

insert into auth.users values ('00000000-0000-0000-0000-0000000007c1'), ('00000000-0000-0000-0000-0000000007c2') on conflict do nothing;
select as_user('00000000-0000-0000-0000-0000000007c1');
select create_company('Kontent Mebel', 'KF Boss', '+998900007c01') as cid \gset
insert into content_items (company_id, platform, format, title, planned_date)
  values (:'cid', 'instagram', 'reels', 'Yotoqxona to''plami Reels', current_date) returning id as k \gset
select _assert((select stage from content_items where id = :'k') = 'PRODUCT', 'yangi kontent PRODUCT bosqichida');
select _fails(format('update content_items set stage = %L where id = %L', 'COPY', :'k'), 'o''tkazib', 'bosqichni sakrab o''tib bo''lmaydi');
update content_items set stage = 'AUDIENCE', data = '{"product":"Yotoqxona"}' where id = :'k';
update content_items set stage = 'IDEA' where id = :'k';
update content_items set stage = 'STRATEGY' where id = :'k';
update content_items set stage = 'COPY' where id = :'k';
update content_items set stage = 'SCRIPT', data = data || '{"copy":"Yangi yotoqxona to''plami"}' where id = :'k';
update content_items set stage = 'DESIGN' where id = :'k';
update content_items set stage = 'CALENDAR' where id = :'k';
update content_items set stage = 'QC' where id = :'k';
select _fails(format('update content_items set stage = %L where id = %L', 'APPROVAL', :'k'), 'QC', 'QC o''tmasdan tasdiqqa yuborilmaydi');
select _fails(format('update content_items set qc_passed = true, qc_hash = md5(data::text) where id = %L', :'k'), 'content_mark_qc', 'qc_hash ni to''g''ridan-to''g''ri qo''yib bo''lmaydi');
select _fails(format('select content_mark_qc(%L)', :'k'), 'QC o''tmagan', 'content_mark_qc: QC o''tmagan bo''lsa xato');
update content_items set qc_passed = true where id = :'k';
select content_mark_qc(:'k');
select _fails(format('update content_items set stage = %L, data = data || %L where id = %L', 'APPROVAL', '{"copy":"o''zgardi"}', :'k'), 'QC', 'QC dan keyin matn o''zgarsa tasdiqqa o''tmaydi');
update content_items set stage = 'APPROVAL' where id = :'k';
select _fails(format('update content_items set data = data || %L where id = %L', '{"copy":"x"}', :'k'), 'tahrirlab', 'tasdiqdagi matnni tahrirlab bo''lmaydi');
select _fails(format('update content_items set stage = %L where id = %L', 'READY', :'k'), 'Boss', 'READY faqat content_decide orqali');
select _fails(format('select content_decide(%L, false, %L)', :'k', ''), 'sabab', 'rad etish sababsiz bo''lmaydi');
select _assert(content_decide(:'k', false, 'Matn uzun') = 'COPY', 'Boss rad etdi → COPY');
select _assert((select not qc_passed and reject_note = 'Matn uzun' from content_items where id = :'k'), 'rad: QC bekor, sabab saqlandi');
update content_items set stage = 'SCRIPT' where id = :'k';
update content_items set stage = 'DESIGN' where id = :'k';
update content_items set stage = 'CALENDAR' where id = :'k';
update content_items set stage = 'QC' where id = :'k';
update content_items set qc_passed = true where id = :'k';
select content_mark_qc(:'k');
update content_items set stage = 'APPROVAL' where id = :'k';
select _assert(content_decide(:'k', true) = 'READY', 'Boss tasdiqladi → READY (nashrga tayyor, nashr qilinmadi)');
select _fails(format('update content_items set metrics = %L where id = %L', '{"source":"Instagram Insights","reach":100}', :'k'), 'ANALYTICS', 'analitika faqat ANALYTICS bosqichida');
update content_items set stage = 'ANALYTICS' where id = :'k';
select _fails(format('update content_items set metrics = %L where id = %L', '{"reach":100}', :'k'), 'manbasiz', 'analitika manbasiz qabul qilinmaydi');
update content_items set metrics = '{"source":"Instagram Insights (qo''lda)","reach":100}' where id = :'k';
select _fails(format('update content_items set is_test = true where id = %L', :'k'), 'TEST', 'is_test o''zgarmaydi');
delete from content_items where id = :'k';
select _assert(exists (select 1 from content_items where id = :'k'), 'kontent o''chirilmaydi (delete siyosati yo''q)');
select _assert((select count(*) from ai_audit_log where details->>'content_id' = :'k') = 19, 'har bir bosqich audit jurnalida');
select _fails(format('insert into content_items (company_id, platform, title, stage) values (%L, %L, %L, %L)', :'cid', 'telegram', 'Sakrash', 'READY'), 'PRODUCT', 'yangi kontent READY bilan yaratilmaydi');

-- Boshqa kompaniya foydalanuvchisi ko'rmaydi va tasdiqlay olmaydi
select as_user('00000000-0000-0000-0000-0000000007c2');
select create_company('Begona Mebel', 'B', '+998900007c02') as cid2 \gset
select _assert((select count(*) from content_items where company_id = :'cid') = 0, 'RLS: begona kompaniya kontentni ko''rmaydi');
select _fails(format('insert into content_items (company_id, platform, title) values (%L, %L, %L)', :'cid', 'telegram', 'Begona'), 'row-level', 'RLS: begona kompaniyaga yozib bo''lmaydi');
reset role;
