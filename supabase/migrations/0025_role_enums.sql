-- 0025: yangi lavozimlar (alohida tranzaksiya: enum qiymati shu tranzaksiyada ishlatilmaydi)
alter type member_role add value if not exists 'director';
alter type member_role add value if not exists 'marketing';
alter type member_role add value if not exists 'warehouse';
