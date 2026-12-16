-- Brewllo night booking: initial schema
-- All app access goes through the Next.js server (service connection), so every table has
-- row-level security switched on with no policies for the anon / authenticated roles.
-- Hosts and guests reach only their own booking through an unguessable per-person token.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Settings: one row; every business number lives here, not in code.
-- ---------------------------------------------------------------------------
create table if not exists settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into settings (id) values (1) on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Menu
-- ---------------------------------------------------------------------------
create table if not exists menu_items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  category text not null default 'Drinks',
  price_cents int not null check (price_cents >= 0),
  image_url text,
  booking_types text[] not null default '{table,group}',
  prepaid boolean not null default false,          -- whole cakes etc: always paid online
  lead_days int not null default 0 check (lead_days >= 0),
  hidden boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists menu_items_sort_idx on menu_items (category, sort, name);

create table if not exists blackout_dates (
  night date primary key,
  reason text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Customers (by phone) carry no-show strikes
-- ---------------------------------------------------------------------------
create table if not exists customers (
  phone text primary key,
  name text,
  email text,
  strikes int not null default 0 check (strikes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------
create table if not exists bookings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                         -- short invite / booking code
  type text not null check (type in ('table', 'group', 'catering')),
  status text not null default 'confirmed'
    check (status in ('pending_payment', 'confirmed', 'cancelled', 'expired', 'completed', 'no_show')),
  night date not null,                               -- Malaysia-time calendar date
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  expected_headcount int not null check (expected_headcount > 0),
  seats_held int not null check (seats_held >= 0),
  whole_space boolean not null default false,
  host_name text not null,
  host_phone text not null,
  host_email text,
  occasion text,
  notes text,
  host_confirmed_at timestamptz,
  arrived_at timestamptz,
  hold_expires_at timestamptz,
  orders_closed_at timestamptz,
  converted_from_group boolean not null default false,
  pay_whole_bill boolean not null default false,
  requires_prepay text check (requires_prepay in ('drink_credit', 'group_order')),
  source text,
  created_by text not null default 'host' check (created_by in ('host', 'admin')),
  cancelled_at timestamptz,
  cancelled_by text check (cancelled_by in ('host', 'brewllo', 'system')),
  cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists bookings_night_idx on bookings (night, starts_at);
create index if not exists bookings_phone_idx on bookings (host_phone, night);
create index if not exists bookings_status_idx on bookings (status, starts_at);

create table if not exists booking_guests (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings (id) on delete cascade,
  role text not null default 'guest' check (role in ('host', 'guest')),
  name text not null,
  phone text,
  email text,
  token text not null unique,
  status text not null default 'joined' check (status in ('joined', 'ordered', 'left', 'removed')),
  added_by_host boolean not null default false,
  paid_at timestamptz,
  paid_cents int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists booking_guests_booking_idx on booking_guests (booking_id);
create index if not exists booking_guests_phone_idx on booking_guests (phone);
create unique index if not exists booking_guests_one_phone_per_booking
  on booking_guests (booking_id, phone)
  where phone is not null and status in ('joined', 'ordered');

create table if not exists guest_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings (id) on delete cascade,
  guest_id uuid not null references booking_guests (id) on delete cascade,
  menu_item_id uuid references menu_items (id) on delete set null,
  name text not null,
  unit_price_cents int not null check (unit_price_cents >= 0),
  qty int not null check (qty > 0),
  note text,
  prepaid boolean not null default false,
  added_at_counter boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists guest_items_guest_idx on guest_items (guest_id);
create index if not exists guest_items_booking_idx on guest_items (booking_id);

-- ---------------------------------------------------------------------------
-- Payments (HitPay) and refunds
-- ---------------------------------------------------------------------------
create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings (id) on delete cascade,
  kind text not null check (kind in ('catering', 'cake', 'drink_credit', 'group_order', 'mixed')),
  amount_cents int not null check (amount_cents > 0),
  currency text not null default 'MYR',
  status text not null default 'pending' check (status in ('pending', 'completed', 'failed', 'expired')),
  hitpay_request_id text unique,
  hitpay_payment_id text,
  checkout_url text,
  refunded_cents int not null default 0,
  breakdown jsonb not null default '{}'::jsonb,       -- cents per kind, e.g. {"cake": 9000, "catering": 0}
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists payments_booking_idx on payments (booking_id);

create table if not exists refunds (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings (id) on delete cascade,
  payment_id uuid references payments (id) on delete set null,
  kind text not null default 'refund' check (kind in ('refund', 'credit')),
  amount_cents int not null check (amount_cents > 0),
  status text not null default 'requested' check (status in ('requested', 'succeeded', 'failed')),
  hitpay_refund_id text,
  reason text,
  created_by text,
  created_at timestamptz not null default now()
);

-- Brewllo credit (e.g. prepaid items cancelled 24-48h before)
create table if not exists credits (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  booking_id uuid references bookings (id) on delete set null,
  amount_cents int not null check (amount_cents > 0),
  expires_at timestamptz not null,
  used_at timestamptz,
  reason text,
  created_at timestamptz not null default now()
);

-- Webhooks may arrive twice: handle each event once.
create table if not exists webhook_events (
  id text primary key,
  source text not null,
  type text,
  payload jsonb,
  received_at timestamptz not null default now()
);

-- Every message sent, with a dedupe key so scheduled jobs never double-send.
create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text unique,
  booking_id uuid references bookings (id) on delete cascade,
  guest_id uuid references booking_guests (id) on delete set null,
  channel text not null,
  template text not null,
  recipient text,
  status text not null default 'sent',
  error text,
  created_at timestamptz not null default now()
);

create table if not exists audit_log (
  id bigserial primary key,
  booking_id uuid references bookings (id) on delete cascade,
  actor text not null,
  action text not null,
  data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_log_booking_idx on audit_log (booking_id, created_at);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create or replace function touch_updated_at() returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['menu_items', 'customers', 'bookings', 'booking_guests'] loop
    execute format('drop trigger if exists %I_touch on %I', t, t);
    execute format('create trigger %I_touch before update on %I for each row execute function touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Seat holds: check and hold seats in one step.
-- Call inside the transaction that inserts / updates the booking. The advisory lock
-- serialises every booking change for the same night until the transaction ends, so two
-- hosts can never both take the last seats or the night's group slot.
-- Returns 'ok', 'full' or 'group_taken'.
-- ---------------------------------------------------------------------------
create or replace function hold_seats(
  p_night date,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_seats int,
  p_is_group boolean,
  p_total_seats int,
  p_groups_per_night int,
  p_exclude_booking uuid default null
) returns text language plpgsql set search_path = public as $$
declare
  v_peak int;
  v_groups int;
begin
  perform pg_advisory_xact_lock(hashtext('brewllo-night'), (p_night - date '2000-01-01'));

  if p_is_group then
    select count(*) into v_groups
    from bookings b
    where b.night = p_night
      and b.type = 'group'
      and (p_exclude_booking is null or b.id <> p_exclude_booking)
      and (b.status = 'confirmed' or (b.status = 'pending_payment' and b.hold_expires_at > now()));
    if v_groups >= p_groups_per_night then
      return 'group_taken';
    end if;
  end if;

  -- Peak seats in use during [p_starts_at, p_ends_at). Usage only rises at a booking's start,
  -- so checking the new start and every overlapping booking start finds the peak.
  select coalesce(max(used), 0) into v_peak
  from (
    select pt.t, sum(b.seats_held) as used
    from (
      select p_starts_at as t
      union
      select b2.starts_at from bookings b2
      where b2.night = p_night and b2.starts_at > p_starts_at and b2.starts_at < p_ends_at
    ) pt
    join bookings b
      on b.night = p_night
     and b.starts_at <= pt.t and b.ends_at > pt.t
     and (p_exclude_booking is null or b.id <> p_exclude_booking)
     and (b.status = 'confirmed' or (b.status = 'pending_payment' and b.hold_expires_at > now()))
    group by pt.t
  ) usage;

  if v_peak + p_seats > p_total_seats then
    return 'full';
  end if;
  return 'ok';
end $$;

-- ---------------------------------------------------------------------------
-- Live headcount: ping the booking's Realtime channel when guests or orders change.
-- The ping carries no personal data; open pages refetch through the server.
-- (Only on Supabase, where the realtime schema exists.)
-- ---------------------------------------------------------------------------
create or replace function notify_booking_change() returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_booking uuid;
  v_code text;
begin
  v_booking := coalesce(new.booking_id, old.booking_id);
  select code into v_code from bookings where id = v_booking;
  if v_code is not null and exists (select 1 from pg_namespace where nspname = 'realtime') then
    begin
      perform realtime.send(jsonb_build_object('at', now()), 'changed', 'booking:' || v_code, false);
    exception when others then
      null; -- never block a booking change because a live ping failed
    end;
  end if;
  return null;
end $$;

drop trigger if exists booking_guests_live on booking_guests;
create trigger booking_guests_live after insert or update or delete on booking_guests
  for each row execute function notify_booking_change();
drop trigger if exists guest_items_live on guest_items;
create trigger guest_items_live after insert or update or delete on guest_items
  for each row execute function notify_booking_change();

create or replace function notify_booking_row_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from pg_namespace where nspname = 'realtime') then
    begin
      perform realtime.send(jsonb_build_object('at', now()), 'changed', 'booking:' || new.code, false);
    exception when others then
      null;
    end;
  end if;
  return null;
end $$;
drop trigger if exists bookings_live on bookings;
create trigger bookings_live after update on bookings
  for each row execute function notify_booking_row_change();

-- ---------------------------------------------------------------------------
-- Row-level security: on everywhere, no client policies. Only the server reaches data.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['settings', 'menu_items', 'blackout_dates', 'customers', 'bookings', 'booking_guests',
                           'guest_items', 'payments', 'refunds', 'credits', 'webhook_events', 'notifications', 'audit_log'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

revoke execute on function hold_seats(date, timestamptz, timestamptz, int, boolean, int, int, uuid) from public;
revoke execute on function notify_booking_change() from public;
revoke execute on function notify_booking_row_change() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function hold_seats(date, timestamptz, timestamptz, int, boolean, int, int, uuid) from anon, authenticated;
    revoke execute on function notify_booking_change() from anon, authenticated;
    revoke execute on function notify_booking_row_change() from anon, authenticated;
  end if;
end $$;
