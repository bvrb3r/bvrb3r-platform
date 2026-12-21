// For disposable empty test databases only. Never write into the source migration directory.
export function stagingSQL(file, sql) {
   if (file === '20260416200000_transfer_platform_admin_to_icloud.sql') {
     sql = sql.replaceAll('bvrb3r@icloud.com','admin@example.invalid').replaceAll('pmcgeefsu@gmail.com','retired@example.invalid')
     sql = "insert into auth.users(id,email,raw_user_meta_data) values (gen_random_uuid(),'admin@example.invalid','{}');\n" + sql
   }
   if (file.startsWith('20260515120100_')) sql = sql.replaceAll('where role in (', 'where role::text in (')
   if (file.startsWith('20260517140000_')) sql = sql.replaceAll('p.role in (','p.role::text in (')
   if (file.startsWith('20260529143000_')) sql = sql.replace('l.reference_code, sl.location_id)', 'l.reference_code, sl.location_id::text)')
   if (file.startsWith('20260623183000_')) sql = sql.slice(0,sql.indexOf('do $$')) + 'commit;'
   if (file.startsWith('20260624150000_')) sql = sql.replace('reference(public.shops.id)', 'reference(public.shops.id::text)')
   if (file.startsWith('20260624150000_')) sql = sql.replace(/(rls_batch_5_is_shop_(?:operator|owner)_reference)\((public\.\w+\.\w+)\)/g,"$1($2::text)")
   if (file.startsWith('20260710174200_')) sql = 'alter table public.profiles add column if not exists updated_at timestamptz default now();\n' + sql
   if (file.startsWith('20260710184500_')) sql = `alter table public.barbers add column if not exists is_bookable boolean default false, add column if not exists is_discoverable boolean default false, add column if not exists status text default 'active', add column if not exists booking_slug text;\n` + sql
   return sql
}
