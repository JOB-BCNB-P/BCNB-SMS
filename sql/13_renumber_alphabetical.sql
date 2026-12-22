-- 13_renumber_alphabetical.sql — จัดรหัสวัสดุใหม่ให้เรียงตามชื่อ (ทั้ง 3 คลัง)
-- กติกา: คงอักษรนำหน้าเดิม (C, D, F, … / SC / ND) แล้วเรียงชื่อภายในแต่ละอักษร
--        อังกฤษ A–Z ก่อน แล้วไทย ก–ฮ (แบบพจนานุกรม) ตัวเลขเรียงตามค่า (450 < 5,000, 7 < 7.5)
--        ชื่อซ้ำกันคงลำดับตามรหัสเดิม
-- ไม่แตะ: ชื่อ จำนวน หน่วย ราคา รูป ฯลฯ — เปลี่ยนเฉพาะ material_id และลำดับแสดงผล (row_no)
-- อัปเดตอ้างอิงในประวัติสต็อก (sms_material_logs) และรายการในใบเบิก (sms_orders.details) ให้ตรงรหัสใหม่
-- รหัสที่ถูกลบไปแล้วแต่ยังอยู่ในประวัติ จะเปลี่ยนเป็น DEL-<รหัสเดิม> เพื่อไม่ให้ไปชนกับรายการใหม่
-- สำรองข้อมูลก่อนแก้ไว้ที่ sms_bak_20261221_* และตารางจับคู่รหัส sms_id_remap_20261221
begin;

create collation if not exists public.sms_th_nat (provider = icu, locale = 'th-u-kn-true-kr-latn-thai');

create table public.sms_bak_20261221_materials as select * from public.sms_materials;
create table public.sms_bak_20261221_material_logs as select * from public.sms_material_logs;
create table public.sms_bak_20261221_orders as select * from public.sms_orders;
alter table public.sms_bak_20261221_materials enable row level security;
alter table public.sms_bak_20261221_material_logs enable row level security;
alter table public.sms_bak_20261221_orders enable row level security;

create table public.sms_id_remap_20261221 as
select material_id as old_id, module, material_name,
       split_part(material_id,'-',1) || '-' || lpad(row_number() over (
         partition by split_part(material_id,'-',1)
         order by regexp_replace(regexp_replace(btrim(material_name), '(\d),(\d{3})', '\1\2', 'g'),
                                 '(\d+)(?![\d.])', '\1.0', 'g') collate public.sms_th_nat,
                  material_id)::text, 4, '0') as new_id
from public.sms_materials;

insert into public.sms_id_remap_20261221 (old_id, module, material_name, new_id)
select distinct x.id, null::text, null::text, 'DEL-' || x.id
from (select material_id id from public.sms_material_logs
      union select d->>'materialID' from public.sms_orders o, jsonb_array_elements(o.details) d) x
where x.id is not null and x.id <> '' and x.id not like 'DEL-%'
  and not exists (select 1 from public.sms_materials m where m.material_id = x.id);
alter table public.sms_id_remap_20261221 enable row level security;

-- 1) วัสดุ (2 จังหวะ กันรหัสชนกัน)
update public.sms_materials m set material_id = '~' || r.new_id
  from public.sms_id_remap_20261221 r where m.material_id = r.old_id;
update public.sms_materials set material_id = substr(material_id, 2) where material_id like '~%';
update public.sms_materials m set row_no = o.rn
  from (select material_id, row_number() over (order by case module when 'office' then 1 when 'medsci' then 2 else 3 end,
                                               split_part(material_id,'-',1), material_id) rn
        from public.sms_materials) o
 where o.material_id = m.material_id;

-- 2) ประวัติสต็อก
update public.sms_material_logs l set material_id = r.new_id
  from public.sms_id_remap_20261221 r where l.material_id = r.old_id;

-- 3) รายการในใบเบิก (คงลำดับและค่าอื่นทุกช่อง)
update public.sms_orders o set details = (
  select jsonb_agg(case when r.new_id is not null then jsonb_set(e.d, '{materialID}', to_jsonb(r.new_id)) else e.d end order by e.ord)
  from jsonb_array_elements(o.details) with ordinality e(d, ord)
  left join public.sms_id_remap_20261221 r on r.old_id = e.d->>'materialID')
where jsonb_array_length(o.details) > 0;

-- 4) ตรวจความถูกต้อง — ผิดแม้แต่จุดเดียว ยกเลิกทั้งหมด
do $chk$
declare n int;
begin
  select count(*) into n from public.sms_materials; if n <> (select count(*) from public.sms_bak_20261221_materials) then raise exception 'จำนวนรายการไม่ตรง'; end if;
  select count(*) into n from public.sms_bak_20261221_materials b
    join public.sms_id_remap_20261221 r on r.old_id = b.material_id
    left join public.sms_materials m on m.material_id = r.new_id
   where m.material_id is null
      or (b.module, b.material_type, b.material_name, b.qty, b.unit, b.price, b.min_qty, b.max_qty, b.location,
          b.description, b.expire_date, b.last_updated, b.picture_url, b.is_active)
         is distinct from
         (m.module, m.material_type, m.material_name, m.qty, m.unit, m.price, m.min_qty, m.max_qty, m.location,
          m.description, m.expire_date, m.last_updated, m.picture_url, m.is_active);
  if n > 0 then raise exception 'ข้อมูลวัสดุเพี้ยน % รายการ', n; end if;

  select count(*) into n from public.sms_bak_20261221_material_logs b
    join public.sms_material_logs l on l.id = b.id
    left join public.sms_id_remap_20261221 r on r.old_id = b.material_id
   where l.material_id is distinct from coalesce(r.new_id, b.material_id)
      or (b.qty_change, b.log_date, b.material_status, b.order_id, b.action, b.created_at)
         is distinct from (l.qty_change, l.log_date, l.material_status, l.order_id, l.action, l.created_at);
  if n > 0 or (select count(*) from public.sms_material_logs) <> (select count(*) from public.sms_bak_20261221_material_logs)
    then raise exception 'ประวัติสต็อกเพี้ยน'; end if;

  select count(*) into n from public.sms_bak_20261221_orders b join public.sms_orders o using (order_id)
   where jsonb_array_length(b.details) <> jsonb_array_length(o.details)
      or exists (select 1 from jsonb_array_elements(b.details) with ordinality x(d, i)
                 join jsonb_array_elements(o.details) with ordinality y(d, i) using (i)
                 left join public.sms_id_remap_20261221 r on r.old_id = x.d->>'materialID'
                 where (x.d - 'materialID') <> (y.d - 'materialID')
                    or (y.d->>'materialID') is distinct from coalesce(r.new_id, x.d->>'materialID'));
  if n > 0 then raise exception 'ใบเบิกเพี้ยน % ใบ', n; end if;

  select count(*) into n from public.sms_material_logs l
   where l.material_id not like 'DEL-%' and not exists (select 1 from public.sms_materials m where m.material_id = l.material_id);
  if n > 0 then raise exception 'ประวัติอ้างรหัสที่ไม่มี % แถว', n; end if;
end
$chk$;

commit;

select json_build_object(
  'materials', (select count(*) from public.sms_materials),
  'changed',   (select count(*) from public.sms_id_remap_20261221 where module is not null and old_id <> new_id),
  'orphans',   (select json_agg(old_id) from public.sms_id_remap_20261221 where module is null),
  'logs',      (select count(*) from public.sms_material_logs),
  'orders',    (select count(*) from public.sms_orders))::text as result;
