-- 0047: ochiq lid havolasi (/api/leads/in/[token]) uchun so'rovlar limiti
-- Hisoblagich: belgilangan oyna (fixed window), bucket = qoida + sha256(token|scope|qiymat).
-- IP, telefon yoki token bu jadvalda ochiq saqlanmaydi.
-- Raqam 0047: 0023–0026 (ibrat-os/faza-3-moliya) va 0040–0046 (claude/ibrat-os-integration) band.
-- DIQQAT: production bazaga faqat Boss "ha" deganidan keyin qo'llanadi.

create table if not exists lead_rate_hits (
  bucket       text        not null,
  window_start timestamptz not null,
  hits         int         not null default 0,
  primary key (bucket, window_start)
);

alter table lead_rate_hits enable row level security;
-- Siyosat (policy) yo'q: anon/authenticated o'qiy ham, yoza ham olmaydi; faqat quyidagi funksiya
revoke all on table lead_rate_hits from public, anon, authenticated;

create or replace function lead_rate_hit(p_buckets text[], p_windows int[])
returns int[]
language plpgsql
security definer
set search_path = public
as $$
declare
  n       int := coalesce(array_length(p_buckets, 1), 0);
  v_now   double precision := extract(epoch from clock_timestamp());
  v_start timestamptz;
  v_hits  int;
  v_out   int[] := '{}';
begin
  if p_windows is null or n <> coalesce(array_length(p_windows, 1), 0) then
    raise exception 'lead_rate_hit: bucket va oyna soni teng emas';
  end if;
  if n > 10 then
    raise exception 'lead_rate_hit: juda ko''p bucket';
  end if;

  for i in 1 .. n loop
    if p_buckets[i] is null or length(p_buckets[i]) not between 1 and 120 then
      raise exception 'lead_rate_hit: bucket noto''g''ri';
    end if;
    if p_windows[i] is null or p_windows[i] < 1 or p_windows[i] > 604800 then
      raise exception 'lead_rate_hit: oyna 1..604800 soniya bo''lishi kerak';
    end if;
    v_start := to_timestamp(floor(v_now / p_windows[i]) * p_windows[i]);
    insert into lead_rate_hits as h (bucket, window_start, hits)
    values (p_buckets[i], v_start, 1)
    on conflict (bucket, window_start) do update set hits = h.hits + 1
    returning h.hits into v_hits;
    v_out := v_out || v_hits;
  end loop;

  -- Eski oynalarni vaqti-vaqti bilan tozalash (eng uzun oyna 1 kun)
  if random() < 0.02 then
    delete from lead_rate_hits where window_start < now() - interval '2 days';
  end if;

  return v_out;
end $$;

revoke execute on function lead_rate_hit(text[], int[]) from public, anon, authenticated;
grant execute on function lead_rate_hit(text[], int[]) to service_role;
