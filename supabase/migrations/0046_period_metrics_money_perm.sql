-- 0046: crm_period_metrics — pul ko'rish huquqi (money.view) yo'q xodim uchun ham ishlaydi.
-- Muammo (0042): ichidagi cash_totals() money.view'siz xodimda xato berardi va butun
-- KPI javobi yiqilardi (dashboard davr paneli, hisobotlar). Endi 'cash' = null qaytadi.
-- Faqat funksiya tanasi almashtiriladi; imzo, ruxsatlar o'zgarmaydi. Rollback: supabase/rollback/0046_down.sql
create or replace function crm_period_metrics(p_company uuid, p_from date, p_to date, p_test boolean default false)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare b record;
begin
  if auth.uid() is not null and not has_perm(p_company, 'reports.view') then
    raise exception 'Ruxsat yo''q';
  end if;
  b := _period_bounds(p_from, p_to);
  return jsonb_build_object(
    'from', p_from, 'to', p_to, 'is_test', p_test,
    'leads', (select count(*) from leads where company_id = p_company and is_test = p_test and merged_into is null
                and created_at >= b.t_from and created_at < b.t_to),
    'won',   (select count(*) from leads where company_id = p_company and is_test = p_test and merged_into is null
                and stage in ('won', 'converted') and created_at >= b.t_from and created_at < b.t_to),
    'by_source', coalesce((
      select jsonb_agg(jsonb_build_object('source', source, 'leads', n, 'won', w) order by n desc) from (
        select source::text, count(*) n, count(*) filter (where stage in ('won', 'converted')) w
        from leads where company_id = p_company and is_test = p_test and merged_into is null
          and created_at >= b.t_from and created_at < b.t_to
        group by source) s), '[]'::jsonb),
    'orders', (select count(*) from orders where company_id = p_company and is_test = p_test
                 and status not in ('draft', 'cancelled') and created_at >= b.t_from and created_at < b.t_to),
    'orders_value', (select coalesce(sum(sale_total - discount), 0) from orders where company_id = p_company
                 and is_test = p_test and status not in ('draft', 'cancelled')
                 and created_at >= b.t_from and created_at < b.t_to),
    -- kassa faqat money.view ruxsati bo'lsa (aks holda null — butun javob yiqilmaydi)
    'cash', case when auth.uid() is null or has_perm(p_company, 'money.view')
                 then cash_totals(p_company, p_from, p_to, p_test) end
  );
end $$;
