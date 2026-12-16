-- Run the booking jobs every 15 minutes from Supabase (works on Vercel's free Hobby plan,
-- which only allows daily Vercel Cron jobs). Run once in the Supabase SQL editor after the
-- first deploy, replacing the two placeholders.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('brewllo-jobs') where exists (select 1 from cron.job where jobname = 'brewllo-jobs');
select cron.schedule(
  'brewllo-jobs',
  '*/15 * * * *',
  $$
  select net.http_get(
    url := 'https://YOUR-DOMAIN/api/cron',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET'),
    timeout_milliseconds := 55000
  );
  $$
);
