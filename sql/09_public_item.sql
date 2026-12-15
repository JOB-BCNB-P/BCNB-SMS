-- 09_public_item.sql — [QR] แสดงรหัส ชื่อ รูป และจำนวนคงเหลือ เมื่อสแกน QR โดยไม่ต้องเข้าสู่ระบบ (เพิ่มคำสั่ง publicItem ใน sms_api)
-- รันใน Supabase SQL Editor ครั้งเดียว (รันซ้ำได้ ไม่กระทบข้อมูล)
do $p$
declare d text := pg_get_functiondef('public.sms_api(text,jsonb)'::regprocedure);
begin
  if position('publicItem' in d) > 0 then return; end if;
  d := replace(d, $o$  when 'getMenuItems' then$o$, $n$  when 'publicItem' then
    -- [QR] ข้อมูลสาธารณะของรายการเดียว (สแกน QR โดยไม่ต้องเข้าสู่ระบบ): รหัส ชื่อ คงเหลือ หน่วย คลัง สถานะ — ไม่มีราคา/ผู้เบิก
    select * into m from sms_materials where lower(material_id) = lower(btrim(coalesce(args->>0,'')));
    if not found then return 'null'::jsonb; end if;
    return jsonb_build_object('id', m.material_id, 'name', m.material_name, 'qty', m.qty, 'unit', m.unit,
      'module', m.module, 'picture', m.picture_url, 'active', m.is_active,
      'expired', (m.expire_date is not null and m.expire_date <= sms_today()),
      'low', (m.min_qty is not null and m.qty < m.min_qty),
      'asof', to_char(now() at time zone 'Asia/Bangkok', 'FMDD/FMMM/YYYY HH24:MI'));

  when 'getMenuItems' then$n$);
  if position('publicItem' in d) = 0 then raise exception 'patch not applied'; end if;
  execute d;
end $p$;
select sms_api('publicItem', '["A-0001"]') as test;
