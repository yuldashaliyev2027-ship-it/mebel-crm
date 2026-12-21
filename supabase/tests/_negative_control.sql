-- Salbiy nazorat (QA audit P2-03): bu fayl ATAYIN yiqiladi.
-- run_local.sh uni yiqilmasa, runner xatolarni yashiryapti deb FAIL qaytaradi.
\set ON_ERROR_STOP 1
do $$ begin
  if 1 + 1 <> 3 then raise exception 'XATO: salbiy nazorat (kutilgan xato)'; end if;
end $$;
select 'bu qator hech qachon chiqmasligi kerak';
