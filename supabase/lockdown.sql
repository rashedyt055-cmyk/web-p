-- Run AFTER you set SUPABASE_SERVICE_KEY (the secret key) on Vercel and redeployed.
-- Removes public (anon) access completely; only the server's secret key can use the tables.
do $$
declare t text;
begin
  foreach t in array array['users','sessions','services','cases','faqs','messages','settings','audit','seo','media'] loop
    execute format('drop policy if exists "app_anon_all" on %I', t);
  end loop;
end $$;
