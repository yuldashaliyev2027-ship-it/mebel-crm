-- 0044: Debitorlar ko'rinishi faqat REAL buyurtmalar (QA P0-01 davomi).
-- Muammo: debtors (0005) TEST buyurtmalarni ham qaytarardi — /pul "Debitorlar" bo'limi va
-- bosh paneldagi "qarzi bor buyurtmalar" soni TEST yozuvlarni sanardi.
-- Yechim: ko'rinish faqat real buyurtmalarni qaytaradi. Ustunlar o'zgarmaydi (mos keluvchan).
-- Ma'lumot o'zgarmaydi; faqat ko'rinish ta'rifi. Rollback: supabase/rollback/0044_down.sql
create or replace view debtors with (security_invoker = true) as
select f.order_id, f.company_id, f.number, f.status, f.revenue, f.paid_by_customer, f.customer_debt,
       o.deadline, o.manager_id, c.id as customer_id, c.full_name as customer_name, c.phone as customer_phone,
       (select max(paid_at) from payments p
         where p.order_id = f.order_id and p.direction = 'in' and p.voided_at is null) as last_paid_at
from order_finance f
join orders o on o.id = f.order_id
join customers c on c.id = o.customer_id
where f.customer_debt > 0 and f.status not in ('draft', 'cancelled') and not f.is_test;
grant select on debtors to authenticated;
