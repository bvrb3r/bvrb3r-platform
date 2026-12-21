-- Isolated staging only. 10:00 UTC = 05:00 EST or 06:00 EDT.
create extension if not exists pg_cron;
select cron.schedule('bvrb3r-qa-daily-close','0 10 * * *','select qa_finance.close_books();');
-- After installing stripe-inbox.sql, upgrade the same named job.
select cron.schedule('bvrb3r-qa-daily-close','0 10 * * *','select qa_finance.close_with_stripe();');
-- After installing refund-policy.sql and refund-controls.sql.
select cron.schedule('bvrb3r-qa-daily-close','0 10 * * *','select qa_finance.close_with_refunds();');
