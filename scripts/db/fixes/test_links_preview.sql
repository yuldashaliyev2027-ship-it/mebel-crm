-- TEST ↔ REAL bog'lanishlarini KO'RISH (faqat o'qish, hech narsa o'zgarmaydi).
-- Prod'da ham xavfsiz: SELECT xolos. Shaxsiy ma'lumot chiqarmaydi (ism/telefon yo'q).
select 'order' as kind, o.id, o.company_id, o.status::text as status, o.created_at,
       o.customer_id as real_customer_id, o.lead_id,
       (select l.is_test from leads l where l.id = o.lead_id) as lead_is_test,
       (select count(*) from payments p where p.order_id = o.id) as payments
from orders o join customers c on c.id = o.customer_id
where o.is_test and not c.is_test
union all
select 'lead', l.id, l.company_id, l.stage::text, l.created_at,
       l.customer_id, null, true, 0
from leads l join customers c on c.id = l.customer_id
where l.is_test and not c.is_test
order by 1, 5;
