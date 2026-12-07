-- Time limits for the app's own database role (2026-12-07; sign-in and
-- pages hung for minutes on 12-04 and 12-07). The app reaches Postgres
-- through Supabase's pooler, which gives it only a handful of server
-- connections. A request that stops halfway (a sleeping or crashed server
-- instance) left its connection "active" for up to the server's 120 s
-- statement limit, and dead clients were noticed only after 30 minutes, so a
-- few of them pinned every pooled connection and everyone else waited.
-- DALAA's queries take well under a second (pg_stat_statements: max ~250 ms).
--
-- Role defaults apply to new sessions; the pooler's connections pick them up
-- as they're replaced. CURRENT_USER is the role migrations and the app use.

-- No statement runs longer than 20 s.
alter role current_user set statement_timeout = '20s';
-- A transaction left open and idle is ended after 15 s.
alter role current_user set idle_in_transaction_session_timeout = '15s';
-- A long query checks every 5 s that its client is still there, and stops if not.
alter role current_user set client_connection_check_interval = '5s';
