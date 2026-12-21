-- test_links_apply.sql ni ORQAGA QAYTARISH (audit jurnali bo'yicha). Hech narsa o'chirilmaydi:
-- yaratilgan "TEST mijoz (ajratilgan)" kartasi qoladi (bo'sh holda), bog'lanishlar eski holatga qaytadi.
-- Eslatma: 0042 o'rnatilgan bazada TEST lidni real mijozga qaytarishni trigger bloklaydi — bu kutilgan himoya.
update orders o set customer_id = (a.diff->'customer_id'->>'old')::uuid
from activity_log a
where a.action = 'test_link_fix' and a.entity = 'orders' and a.entity_id = o.id
  and o.customer_id = (a.diff->'customer_id'->>'new')::uuid;
update leads l set customer_id = (a.diff->'customer_id'->>'old')::uuid
from activity_log a
where a.action = 'test_link_fix' and a.entity = 'leads' and a.entity_id = l.id
  and l.customer_id = (a.diff->'customer_id'->>'new')::uuid;
