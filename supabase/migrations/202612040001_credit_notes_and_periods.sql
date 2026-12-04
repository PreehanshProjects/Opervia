-- Opervia: credit notes, and figures for a period.
-- Run once in the Supabase SQL Editor, after 202609160005_ledger_search_and_totals.sql.
--
-- ADDITIVE ONLY. This creates one table, one sequence and two functions, and
-- replaces the functions that compute balances so they count credit notes.
-- It does not alter, move or delete any existing invoice, payment, customer,
-- opening balance or expense. The whole file runs in one transaction: it
-- applies completely or not at all.
--
-- 1. Credit notes
--    A wrong amount on an invoice that has a payment against it could not be
--    put right: editing, voiding and deleting are all refused once money has
--    arrived, which is correct for a record of what happened. A credit note is
--    the honest correction. It is a new numbered document (CN-1001, ...) that
--    reduces what is owed on one invoice, with a reason, and it prints. Nothing
--    already recorded changes.
--
--    A credit note can reduce an invoice by at most what is still owed on it,
--    so no balance ever goes below zero. Money already received that should not
--    have been is a refund, which this version does not record.
--
--    Like a payment, a credit note pins its invoice: it can no longer be
--    edited, voided or deleted.
--
-- 2. Period figures
--    period_summary(from, to) returns what was billed, credited, received and
--    spent between two dates, so Home can say how this month compares with the
--    last instead of showing totals since the first day.
begin;

-- 1. The record --------------------------------------------------------------
create sequence if not exists public.credit_note_number_seq start 1001;

create table if not exists public.credit_notes (
 id uuid primary key,
 owner_id uuid not null references auth.users(id) on delete cascade,
 number text not null unique,
 invoice_id uuid not null,
 customer_id uuid not null,
 date date not null,
 amount numeric not null check(amount > 0 and amount = round(amount, 2)),
 reason text not null check(length(trim(reason)) between 1 and 500),
 created_at timestamptz not null default now(),
 unique(id, owner_id),
 foreign key(invoice_id, owner_id) references public.invoices(id, owner_id),
 foreign key(customer_id, owner_id) references public.customers(id, owner_id)
);
create index if not exists credit_notes_invoice_idx on public.credit_notes(invoice_id, owner_id);
create index if not exists credit_notes_owner_date_idx on public.credit_notes(owner_id, date);

alter table public.credit_notes enable row level security;
revoke all on public.credit_notes from anon, authenticated;
revoke all on sequence public.credit_note_number_seq from anon, authenticated;
-- Read-only to the browser, exactly like invoices and payments. The definer
-- function below is the only way one is written.
grant select on public.credit_notes to authenticated;
drop policy if exists own_credit_notes on public.credit_notes;
create policy own_credit_notes on public.credit_notes for select to authenticated
 using (owner_id = (select auth.uid()));

-- 2. Issuing one -------------------------------------------------------------
create or replace function public.create_credit_note(payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
 uid uuid := auth.uid(); note_id uuid := (payload->>'id')::uuid;
 inv public.invoices; amount numeric := (payload->>'amount')::numeric;
 note_date date := (payload->>'date')::date; reason text := trim(coalesce(payload->>'reason', ''));
 paid numeric; credited numeric;
begin
 if uid is null then raise exception 'Authentication required'; end if;
 if note_id is null then raise exception 'Credit note ID required'; end if;
 -- Retried with the same id after a dropped connection: already done.
 perform pg_advisory_xact_lock(hashtextextended(note_id::text, 0));
 if exists(select 1 from public.credit_notes where id = note_id and owner_id = uid) then return note_id; end if;
 select * into inv from public.invoices
  where id = (payload->>'invoice_id')::uuid and owner_id = uid for update;
 if not found or inv.voided then raise exception 'Active invoice not found'; end if;
 if amount is null or amount <= 0 or amount <> round(amount, 2) then
  raise exception 'Enter a valid credit amount';
 end if;
 select coalesce(sum(p.amount), 0) into paid from public.payments p
  where p.invoice_id = inv.id and p.owner_id = uid;
 select coalesce(sum(c.amount), 0) into credited from public.credit_notes c
  where c.invoice_id = inv.id and c.owner_id = uid;
 if amount > inv.total - paid - credited then
  raise exception 'A credit note cannot be more than what is still owed on the invoice';
 end if;
 if note_date is null or note_date < inv.date or note_date > public.opervia_today() then
  raise exception 'Credit note date must be between the invoice date and today';
 end if;
 if length(reason) not between 1 and 500 then raise exception 'Give a reason for the credit note'; end if;
 insert into public.credit_notes(id, owner_id, number, invoice_id, customer_id, date, amount, reason)
 values (note_id, uid, 'CN-' || nextval('public.credit_note_number_seq'), inv.id,
         inv.customer_id, note_date, amount, reason);
 return note_id;
end;
$$;
revoke all on function public.create_credit_note(jsonb) from public, anon, authenticated;
grant execute on function public.create_credit_note(jsonb) to authenticated;

-- 3. Payments count credit notes ---------------------------------------------
-- Unchanged from 202609140002 except one line: the balance a payment may not
-- exceed now subtracts what has been credited.
create or replace function public.record_payment(payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
 uid uuid:=auth.uid(); inv public.invoices; amount_paid numeric; new_amount numeric:=(payload->>'amount')::numeric;
 pay_id uuid:=(payload->>'id')::uuid; pay_date date:=(payload->>'date')::date;
 cust_id uuid:=(payload->>'customer_id')::uuid; opening public.opening_balances;
begin
 if uid is null then raise exception 'Authentication required'; end if;
 if pay_id is null then raise exception 'Payment ID required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(pay_id::text,0));
 if exists(select 1 from public.payments where id=pay_id and owner_id=uid) then return pay_id; end if;
 if new_amount is null or new_amount<=0 or new_amount<>round(new_amount,2) then raise exception 'Enter a valid payment amount'; end if;

 -- Settling an opening balance: no invoice is involved.
 if cust_id is not null then
  select * into opening from public.opening_balances where customer_id=cust_id and owner_id=uid for update;
  if not found then raise exception 'This customer has no opening balance'; end if;
  select coalesce(sum(amount),0) into amount_paid from public.payments where customer_id=cust_id and owner_id=uid;
  if new_amount > opening.amount - amount_paid then raise exception 'Payment exceeds the opening balance still owed'; end if;
  if pay_date is null or pay_date<opening.date or pay_date>public.opervia_today() then raise exception 'Payment date must be between the opening date and today'; end if;
  insert into public.payments(id,owner_id,invoice_id,customer_id,date,amount,method,reference)
  values(pay_id,uid,null,cust_id,pay_date,new_amount,payload->>'method',coalesce(payload->>'reference',''));
  return pay_id;
 end if;

 -- Settling an invoice: what is owed is the total less payments and credit notes.
 select * into inv from public.invoices where id=(payload->>'invoice_id')::uuid and owner_id=uid for update;
 if not found or inv.voided then raise exception 'Active invoice not found'; end if;
 select coalesce(sum(amount),0) into amount_paid from public.payments where invoice_id=inv.id and owner_id=uid;
 amount_paid := amount_paid + coalesce((select sum(c.amount) from public.credit_notes c
                                         where c.invoice_id=inv.id and c.owner_id=uid),0);
 if new_amount>inv.total-amount_paid then raise exception 'Payment exceeds balance or has an invalid amount'; end if;
 if pay_date is null or pay_date<inv.date or pay_date>public.opervia_today() then raise exception 'Payment date must be between invoice date and today'; end if;
 insert into public.payments(id,owner_id,invoice_id,date,amount,method,reference)
 values(pay_id,uid,inv.id,pay_date,new_amount,payload->>'method',coalesce(payload->>'reference',''));
 return pay_id;
end;
$$;
revoke all on function public.record_payment(jsonb) from public, anon, authenticated;
grant execute on function public.record_payment(jsonb) to authenticated;

-- 4. A credited invoice is pinned, like a paid one ---------------------------
create or replace function public.void_invoice(invoice_uuid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid:=auth.uid(); inv public.invoices;
begin
 if uid is null then raise exception 'Authentication required'; end if;
 select * into inv from public.invoices where id=invoice_uuid and owner_id=uid for update;
 if not found then raise exception 'Invoice not found'; end if;
 if exists(select 1 from public.payments where invoice_id=invoice_uuid) then raise exception 'An invoice with payments cannot be voided'; end if;
 if exists(select 1 from public.credit_notes where invoice_id=invoice_uuid and owner_id=uid) then
  raise exception 'An invoice with a credit note cannot be voided';
 end if;
 update public.invoices set voided=true where id=invoice_uuid and owner_id=uid;
end;
$$;
revoke all on function public.void_invoice(uuid) from public, anon, authenticated;
grant execute on function public.void_invoice(uuid) to authenticated;

-- Unchanged from 202609160001 except the credit-note check.
create or replace function public.update_invoice(payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
 uid uuid := auth.uid(); inv_id uuid := (payload->>'id')::uuid; inv public.invoices;
 cust public.customers; profile jsonb; entry jsonb;
 qty numeric; price numeric; rate numeric; sub numeric := 0; tax_amount numeric; grand numeric;
 deposit numeric; inv_date date; due date;
begin
 if uid is null then raise exception 'Authentication required'; end if;
 if inv_id is null then raise exception 'Invoice ID required'; end if;
 select * into inv from public.invoices where id=inv_id and owner_id=uid for update;
 if not found then raise exception 'Invoice not found'; end if;
 if inv.voided then raise exception 'A voided invoice cannot be edited'; end if;
 if exists(select 1 from public.payments where invoice_id=inv_id and owner_id=uid) then
  raise exception 'An invoice with a payment against it cannot be edited';
 end if;
 if exists(select 1 from public.credit_notes where invoice_id=inv_id and owner_id=uid) then
  raise exception 'An invoice with a credit note cannot be edited';
 end if;
 select * into cust from public.customers where id=(payload->>'customer_id')::uuid and owner_id=uid;
 if not found then raise exception 'Customer not found'; end if;
 select details into profile from public.business_profiles where owner_id=uid;
 if profile is null or coalesce(trim(profile->>'name'),'')='' then raise exception 'Save your business details in Settings first'; end if;
 profile := profile - 'logo';
 inv_date := (payload->>'date')::date; due := (payload->>'due_date')::date;
 if inv_date is null or due is null or due<inv_date then raise exception 'Invalid invoice dates'; end if;
 if jsonb_typeof(payload->'items') is distinct from 'array' then raise exception 'Invoice items required'; end if;
 if jsonb_array_length(payload->'items') not between 1 and 100 then raise exception 'Use between 1 and 100 items'; end if;
 for entry in select value from jsonb_array_elements(payload->'items') loop
  if coalesce(length(trim(entry->>'description')),0) not between 1 and 500 then raise exception 'Item description required (maximum 500 characters)'; end if;
  if coalesce(length(entry->>'unit'),0) not between 1 and 20 or coalesce(length(entry->>'section'),0)>100 then raise exception 'Invalid unit or section'; end if;
  qty:=(entry->>'quantity')::numeric;price:=(entry->>'price')::numeric;
  if qty is null or qty<=0 or qty>1000000 or qty<>round(qty,3) or price is null or price<0 or price>100000000 or price<>round(price,2) then raise exception 'Invalid quantity or price'; end if;
  sub:=sub+round(qty*price,2);
 end loop;
 rate:=(payload->>'tax_rate')::numeric;deposit:=coalesce((payload->>'deposit')::numeric,0);
 if rate is null or rate<0 or rate>100 or rate<>round(rate,2) then raise exception 'Invalid tax rate'; end if;
 tax_amount:=round(sub*rate/100,2);grand:=sub+tax_amount;
 if grand>10000000000 then raise exception 'Invoice total exceeds MUR 10 billion'; end if;
 if deposit<0 or deposit>grand or deposit<>round(deposit,2) then raise exception 'Invalid deposit'; end if;
 if deposit>0 and inv_date>public.opervia_today() then raise exception 'A payment cannot be recorded in the future'; end if;
 update public.invoices set
   customer_id=cust.id, customer=to_jsonb(cust)-'owner_id', business=profile,
   date=inv_date, due_date=due, items=payload->'items',
   notes=coalesce(payload->>'notes',''), tax_rate=rate,
   subtotal=sub, tax=tax_amount, total=grand
  where id=inv_id and owner_id=uid;
 if deposit>0 then
  insert into public.payments(id,owner_id,invoice_id,date,amount,method,reference)
  values(gen_random_uuid(),uid,inv_id,inv_date,deposit,payload->>'method','Initial deposit');
 end if;
 return inv_id;
end;
$$;

create or replace function public.delete_invoice(invoice_uuid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid:=auth.uid(); inv public.invoices;
begin
 if uid is null then raise exception 'Authentication required'; end if;
 select * into inv from public.invoices where id=invoice_uuid and owner_id=uid for update;
 if not found then raise exception 'Invoice not found'; end if;
 if exists(select 1 from public.payments where invoice_id=invoice_uuid and owner_id=uid) then
  raise exception 'An invoice with a payment against it cannot be deleted. Void it instead.';
 end if;
 if exists(select 1 from public.credit_notes where invoice_id=invoice_uuid and owner_id=uid) then
  raise exception 'An invoice with a credit note stays on record.';
 end if;
 delete from public.invoices where id=invoice_uuid and owner_id=uid;
end;
$$;
revoke all on function public.update_invoice(jsonb), public.delete_invoice(uuid) from public, anon, authenticated;
grant execute on function public.update_invoice(jsonb), public.delete_invoice(uuid) to authenticated;

-- 5. Every balance counts credit notes ---------------------------------------
-- list_invoices: as in 202609140004, with "settled" now payments plus credit
-- notes, a 'credited' figure on each row, and the status Credited for an
-- invoice settled with the help of a credit note.
create or replace function public.list_invoices(payload jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
with base as (
  select
    i.*,
    coalesce((select sum(p.amount) from public.payments p
              where p.invoice_id = i.id and p.owner_id = i.owner_id), 0) as paid,
    coalesce((select sum(c.amount) from public.credit_notes c
              where c.invoice_id = i.id and c.owner_id = i.owner_id), 0) as credited
  from public.invoices i
  where i.owner_id = (select auth.uid())
),
typed as (
  select
    b.*,
    b.paid + b.credited as settled,
    round(b.total - b.paid - b.credited, 2) as balance_due,
    case
      when b.voided then 'Void'
      when b.total - b.paid - b.credited <= 0 and b.credited > 0 then 'Credited'
      when b.total - b.paid - b.credited <= 0 then 'Paid'
      when b.due_date < public.opervia_today() then 'Overdue'
      when b.paid + b.credited > 0 then 'Partial'
      else 'Unpaid'
    end as derived_status
  from base b
),
filtered as (
  select * from typed t
  where
    (coalesce(payload->>'status', 'All') = 'All'
      or t.derived_status = payload->>'status')
    and (payload->>'customer_id' is null
      or t.customer_id = (payload->>'customer_id')::uuid)
    and (payload->>'from' is null or t.date >= (payload->>'from')::date)
    and (payload->>'to' is null or t.date <= (payload->>'to')::date)
    and (coalesce(payload->>'search', '') = ''
      or t.number ilike '%' || (payload->>'search') || '%'
      or t.customer->>'name' ilike '%' || (payload->>'search') || '%')
)
select jsonb_build_object(
  'total', (select count(*) from filtered),
  'rows', coalesce((
    select jsonb_agg(to_jsonb(f) - 'owner_id' - 'paid' - 'settled'
                     order by f.date desc, f.number desc)
    from (
      select * from filtered
      order by date desc, number desc
      limit least(greatest(coalesce((payload->>'limit')::int, 25), 1), 200)
      offset greatest(coalesce((payload->>'offset')::int, 0), 0)
    ) f
  ), '[]'::jsonb)
);
$$;

create or replace function public.workspace_summary()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
with uid as (select auth.uid() as id),
live as (
  select i.id, i.total, i.due_date,
    coalesce((select sum(p.amount) from public.payments p
              where p.invoice_id = i.id and p.owner_id = i.owner_id), 0)
    + coalesce((select sum(c.amount) from public.credit_notes c
                where c.invoice_id = i.id and c.owner_id = i.owner_id), 0) as settled
  from public.invoices i
  where i.owner_id = (select id from uid) and not i.voided
),
opening as (
  select o.customer_id, o.amount,
    coalesce((select sum(p.amount) from public.payments p
              where p.customer_id = o.customer_id and p.owner_id = o.owner_id
                and p.invoice_id is null), 0) as settled
  from public.opening_balances o
  where o.owner_id = (select id from uid)
)
select jsonb_build_object(
  'invoiceOutstanding',
    coalesce((select round(sum(greatest(total - settled, 0)), 2) from live), 0),
  'openingOutstanding',
    coalesce((select round(sum(greatest(amount - settled, 0)), 2) from opening), 0),
  'unpaidCount',
    (select count(*) from live where total - settled > 0),
  'invoiceCount',
    (select count(*) from public.invoices where owner_id = (select id from uid) and not voided),
  'overdueCount',
    (select count(*) from live where total - settled > 0 and due_date < public.opervia_today()),
  'overdueAmount',
    coalesce((select round(sum(total - settled), 2) from live
              where total - settled > 0 and due_date < public.opervia_today()), 0),
  'received',
    coalesce((select round(sum(amount), 2) from public.payments
              where owner_id = (select id from uid)), 0),
  'expenses',
    coalesce((select round(sum(amount), 2) from public.expenses
              where owner_id = (select id from uid)), 0),
  'expenseCount',
    (select count(*) from public.expenses where owner_id = (select id from uid)),
  'customerCount',
    (select count(*) from public.customers where owner_id = (select id from uid))
);
$$;

create or replace function public.customer_balances()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
with uid as (select auth.uid() as id),
per_invoice as (
  select i.customer_id,
    sum(i.total
        - coalesce((select sum(p.amount) from public.payments p
                    where p.invoice_id = i.id and p.owner_id = i.owner_id), 0)
        - coalesce((select sum(c.amount) from public.credit_notes c
                    where c.invoice_id = i.id and c.owner_id = i.owner_id), 0)) as owed
  from public.invoices i
  where i.owner_id = (select id from uid) and not i.voided
  group by i.customer_id
),
per_opening as (
  select o.customer_id,
    o.amount - coalesce((select sum(p.amount) from public.payments p
                         where p.customer_id = o.customer_id and p.owner_id = o.owner_id
                           and p.invoice_id is null), 0) as owed
  from public.opening_balances o
  where o.owner_id = (select id from uid)
),
combined as (
  select customer_id, owed from per_invoice
  union all
  select customer_id, greatest(owed, 0) from per_opening
)
select coalesce(
  jsonb_object_agg(customer_id::text, round(total_owed, 2)),
  '{}'::jsonb
)
from (
  select customer_id, sum(owed) as total_owed
  from combined group by customer_id
) totals;
$$;

-- list_ledger: as in 202609160005, plus credit notes as credits in the account
-- ledger. A credit note is not cash, so the cash book never shows one.
create or replace function public.list_ledger(payload jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
with uid as (select auth.uid() as id),
cfg as (
  select
    case when payload->>'mode' = 'cash' then 'cash' else 'account' end as mode,
    case when payload->>'mode' = 'cash' then null
         else nullif(payload->>'customer_id', '')::uuid end as customer_id
),
entries as (
  select
    'opening-' || o.customer_id::text as id,
    o.date,
    'Opening balance' as label,
    coalesce(c.name, 'Customer')
      || ' · ' || coalesce(nullif(o.note, ''), 'owed before Opervia') as detail,
    'Opening' as type, 0 as sort_rank,
    o.amount as debit, 0::numeric as credit
  from public.opening_balances o
  join public.customers c on c.id = o.customer_id and c.owner_id = o.owner_id
  where o.owner_id = (select id from uid)
    and (select mode from cfg) = 'account'
    and ((select customer_id from cfg) is null
      or o.customer_id = (select customer_id from cfg))
  union all
  select
    i.id::text, i.date, i.number, i.customer->>'name',
    'Invoice', 1, i.total, 0::numeric
  from public.invoices i
  where i.owner_id = (select id from uid) and not i.voided
    and (select mode from cfg) = 'account'
    and ((select customer_id from cfg) is null
      or i.customer_id = (select customer_id from cfg))
  union all
  select
    p.id::text, p.date, 'Payment received',
    i.number || ' · ' || p.method, 'Payment', 2, 0::numeric, p.amount
  from public.payments p
  join public.invoices i on i.id = p.invoice_id and i.owner_id = p.owner_id
  where p.owner_id = (select id from uid) and not i.voided
    and ((select customer_id from cfg) is null
      or i.customer_id = (select customer_id from cfg))
  union all
  select
    p.id::text, p.date, 'Payment received',
    'Opening balance · ' || p.method, 'Payment', 2, 0::numeric, p.amount
  from public.payments p
  where p.owner_id = (select id from uid) and p.invoice_id is null
    and p.customer_id is not null
    and ((select customer_id from cfg) is null
      or p.customer_id = (select customer_id from cfg))
  union all
  -- Credit notes reduce what is owed, so they sit with payments as credits.
  select
    cn.id::text, cn.date, cn.number,
    'Credit note · ' || i.number || ' · ' || cn.reason, 'Credit', 2, 0::numeric, cn.amount
  from public.credit_notes cn
  join public.invoices i on i.id = cn.invoice_id and i.owner_id = cn.owner_id
  where cn.owner_id = (select id from uid)
    and (select mode from cfg) = 'account'
    and ((select customer_id from cfg) is null
      or cn.customer_id = (select customer_id from cfg))
  union all
  select
    e.id::text, e.date, e.category,
    case when e.note = '' then e.description else e.description || ' · ' || e.note end,
    'Expense', 3, e.amount, 0::numeric
  from public.expenses e
  where e.owner_id = (select id from uid)
    and (select mode from cfg) = 'cash'
),
ranged as (
  select * from entries e
  where (payload->>'from' is null or e.date >= (payload->>'from')::date)
    and (payload->>'to' is null or e.date <= (payload->>'to')::date)
    and (coalesce(payload->>'search', '') = ''
      or e.label ilike '%' || (payload->>'search') || '%'
      or e.detail ilike '%' || (payload->>'search') || '%')
),
running as (
  select r.*,
    round(sum(case when (select mode from cfg) = 'cash'
                   then r.credit - r.debit
                   else r.debit - r.credit end)
      over (order by r.date, r.sort_rank, r.id
            rows between unbounded preceding and current row), 2) as balance
  from ranged r
)
select jsonb_build_object(
  'total', (select count(*) from running),
  'closing', coalesce((
    select balance from running order by date desc, sort_rank desc, id desc limit 1
  ), 0),
  'debits', (select coalesce(round(sum(debit), 2), 0) from running),
  'credits', (select coalesce(round(sum(credit), 2), 0) from running),
  'rows', coalesce((
    select jsonb_agg(to_jsonb(f) - 'sort_rank' order by f.date, f.sort_rank, f.id)
    from (
      select id, date, label, detail, type, sort_rank, debit, credit, balance
      from running
      order by date, sort_rank, id
      limit least(greatest(coalesce((payload->>'limit')::int, 50), 1), 500)
      offset greatest(coalesce((payload->>'offset')::int, 0), 0)
    ) f
  ), '[]'::jsonb)
);
$$;

revoke all on function
  public.list_invoices(jsonb), public.workspace_summary(),
  public.customer_balances(), public.list_ledger(jsonb)
  from public, anon, authenticated;
grant execute on function
  public.list_invoices(jsonb), public.workspace_summary(),
  public.customer_balances(), public.list_ledger(jsonb)
  to authenticated;

-- 6. Figures for a period -----------------------------------------------------
-- Billed is invoices raised (not void) dated in the period; credited is credit
-- notes dated in it; received is every payment dated in it, opening-balance
-- settlements included; spent is expenses dated in it.
create or replace function public.period_summary(payload jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
with uid as (select auth.uid() as id),
span as (
  select (payload->>'from')::date as f, (payload->>'to')::date as t
)
select jsonb_build_object(
  'billed', coalesce((select round(sum(i.total), 2) from public.invoices i, span
                      where i.owner_id = (select id from uid) and not i.voided
                        and i.date between span.f and span.t), 0),
  'invoices', (select count(*) from public.invoices i, span
               where i.owner_id = (select id from uid) and not i.voided
                 and i.date between span.f and span.t),
  'credited', coalesce((select round(sum(c.amount), 2) from public.credit_notes c, span
                        where c.owner_id = (select id from uid)
                          and c.date between span.f and span.t), 0),
  'received', coalesce((select round(sum(p.amount), 2) from public.payments p, span
                        where p.owner_id = (select id from uid)
                          and p.date between span.f and span.t), 0),
  'expenses', coalesce((select round(sum(e.amount), 2) from public.expenses e, span
                        where e.owner_id = (select id from uid)
                          and e.date between span.f and span.t), 0)
);
$$;
revoke all on function public.period_summary(jsonb) from public, anon, authenticated;
grant execute on function public.period_summary(jsonb) to authenticated;

commit;
