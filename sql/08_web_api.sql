-- 08_web_api.sql — API สำหรับหน้าเว็บ BCNB-SMS (GitHub Pages + Supabase Auth: Google @bcn.ac.th)
-- หน้าเว็บเรียกฟังก์ชันเดียว:  rpc('sms_api', { fn: 'ชื่อฟังก์ชันเดิมใน .gs', args: [อาร์กิวเมนต์...] })
-- ตรวจตัวตนจากอีเมลใน JWT ของ Supabase Auth (ปลอมแปลงไม่ได้) + ตรวจสิทธิ์เมนูเหมือน .gs เดิมทุกจุด
-- ตารางทั้งหมดยังปิด (RLS เปิด ไม่มี policy) — anon/authenticated เข้าถึงข้อมูลได้ทางฟังก์ชันนี้เท่านั้น
-- รันซ้ำได้ ไม่กระทบข้อมูลเดิม

-- ---------- ตัวช่วย ----------
create or replace function public.sms_num_or_null(p text) returns numeric
language plpgsql immutable set search_path = public as
$$
begin
  if p is null or btrim(p) = '' then return null; end if;
  return replace(btrim(p), ',', '')::numeric;
exception when others then return null;
end $$;

create or replace function public.sms_iso_or_null(p text) returns date
language sql immutable set search_path = public as
$$ select case when p ~ '^\d{4}-\d{2}-\d{2}$' then p::date else null end $$;

-- ผู้ใช้ที่ล็อกอินอยู่ (จากอีเมลใน JWT)
create or replace function public.sms_me() returns public.sms_users
language plpgsql stable security definer set search_path = public as
$$
declare u sms_users; e text := lower(coalesce(auth.jwt()->>'email', ''));
begin
  if e = '' then raise exception '🔒 กรุณาเข้าสู่ระบบด้วยบัญชี Google @bcn.ac.th'; end if;
  if e !~ '@bcn\.ac\.th$' then raise exception '⚠️ กรุณาใช้บัญชี @bcn.ac.th (ตอนนี้คือ %)', e; end if;
  select * into u from sms_users where username = e;
  if not found then raise exception '⚠️ บัญชี % ยังไม่ได้ลงทะเบียนในระบบ กรุณาติดต่อผู้ดูแลระบบ', e; end if;
  if not u.is_active then raise exception '⚠️ ชื่อผู้ใช้งานนี้ถูกระงับการใช้งาน'; end if;
  return u;
end $$;

-- สิทธิ์เมนูตามระดับ (SuperAdmin มีทุกเมนู กันล็อกตัวเองออก)
create or replace function public.sms_has_menu(p_level text, p_item text) returns boolean
language sql stable security definer set search_path = public as
$$
  select p_level = 'SuperAdmin' or coalesce((
    select case p_level when 'Admin' then admin when 'SuperUser' then super_user when 'Student' then student else user_role end
      from sms_users_menu where menu_item = p_item), false)
$$;

create or replace function public.sms_mod_menu(p_module text, p_key text) returns text
language sql immutable as
$$
  select case coalesce(nullif(p_module,''),'office')
    when 'medsci'  then case p_key when 'req' then 'manuLi20' when 'app' then 'manuLi21' when 'data' then 'manuLi22' else 'manuLi23' end
    when 'nondrug' then case p_key when 'req' then 'manuLi30' when 'app' then 'manuLi31' when 'data' then 'manuLi32' else 'manuLi33' end
    else                case p_key when 'req' then 'manuLi2'  when 'app' then 'manuLi3'  when 'data' then 'manuLi4'  else 'manuLi5'  end
  end
$$;

create or replace function public.sms_mod(p text) returns text language sql immutable as
$$ select case when p in ('office','medsci','nondrug') then p else 'office' end $$;

create or replace function public.sms_require_menu(p_item text) returns public.sms_users
language plpgsql stable security definer set search_path = public as
$$
declare u sms_users := sms_me();
begin
  if not sms_has_menu(u.level, p_item) then raise exception '⚠️ คุณไม่มีสิทธิ์ใช้งานฟังก์ชันนี้'; end if;
  return u;
end $$;

create or replace function public.sms_user_json(u public.sms_users) returns jsonb
language sql stable as
$$
  select jsonb_build_object('uiduser', u.uid, 'username', u.username, 'password', '', 'fullname', u.fullname,
    'department', u.agency, 'group', u.department, 'level', u.level, 'imgUser', u.img_url, 'sigUser', u.sig_url,
    'status', u.is_active)
$$;

create or replace function public.sms_lookup_rows(p_sheet text) returns jsonb
language plpgsql stable security definer set search_path = public as
$$
declare t text := case p_sheet when 'Agency' then 'sms_agencies' when 'Department' then 'sms_departments'
                                when 'Category' then 'sms_categories' when 'Unit' then 'sms_units' end;
        r jsonb;
begin
  if t is null then return '[]'::jsonb; end if;
  execute format('select coalesce(jsonb_agg(jsonb_build_array(id::text, name) order by row_no), ''[]'') from public.%I', t) into r;
  return r;
end $$;

-- ---------- ตัวกลาง ----------
create or replace function public.sms_api(fn text, args jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path = public as
$$
declare
  a0 jsonb := args->0;  a1 jsonb := args->1;
  me sms_users; o sms_orders; m sms_materials; u sms_users;
  v text; v2 text; t text; r jsonb; lvl int; acted_uid text := ''; acted_name text := '';
  a1u text; a2u text; a1n text := ''; a2n text := '';
begin
  case fn

  -- ===== ไม่ต้องล็อกอิน (หน้าเข้าสู่ระบบใช้) =====
  when 'getSet' then
    -- รหัสโฟลเดอร์ Drive (ตำแหน่ง 1-2) แสดงเฉพาะผู้มีสิทธิ์ตั้งค่าระบบ
    begin me := sms_me(); exception when others then me := null; end;
    return (select jsonb_agg(jsonb_build_array(case when g.i in (1,2) and (me.uid is null or not sms_has_menu(me.level,'manuLi7'))
                                                    then '' else coalesce(s.value,'') end) order by g.i)
              from generate_series(1,7) g(i) left join sms_settings s on s.position = g.i);

  when 'publicItem' then
    -- [QR] ข้อมูลสาธารณะของรายการเดียว (สแกน QR โดยไม่ต้องเข้าสู่ระบบ): รหัส ชื่อ คงเหลือ หน่วย คลัง สถานะ — ไม่มีราคา/ผู้เบิก
    select * into m from sms_materials where lower(material_id) = lower(btrim(coalesce(args->>0,'')));
    if not found then return 'null'::jsonb; end if;
    return jsonb_build_object('id', m.material_id, 'name', m.material_name, 'qty', m.qty, 'unit', m.unit,
      'module', m.module, 'picture', m.picture_url, 'active', m.is_active,
      'expired', (m.expire_date is not null and m.expire_date <= sms_today()),
      'low', (m.min_qty is not null and m.qty < m.min_qty),
      'asof', to_char(now() at time zone 'Asia/Bangkok', 'FMDD/FMMM/YYYY HH24:MI'));

  when 'getMenuItems' then
    return coalesce((select jsonb_object_agg(menu_item, jsonb_build_object('SuperAdmin', super_admin, 'Admin', admin,
              'SuperUser', super_user, 'User', user_role, 'Student', student)) from sms_users_menu), '{}'::jsonb);

  -- ===== เข้าสู่ระบบ / ออกจากระบบ =====
  when 'checkUsers' then
    begin
      me := sms_me();
    exception when others then
      return to_jsonb(SQLERRM);       -- หน้าเว็บเดิมรับข้อความแจ้งเตือนเป็น string
    end;
    if coalesce(args->>2,'') <> '__silent__' then
      insert into sms_user_logs (uid, username, ip_address, browser, status)
      values (me.uid, me.username, coalesce(args->>2,''), left(coalesce(args->>3,''), 200), 'เข้าสู่ระบบ');
    end if;
    return sms_user_json(me);

  when 'checkLogoutUsers' then
    begin
      me := sms_me();
      insert into sms_user_logs (uid, username, ip_address, browser, status)
      values (me.uid, me.username, coalesce(args->>2,''), left(coalesce(args->>3,''), 200), 'ออกจากระบบ');
    exception when others then null;
    end;
    return 'true'::jsonb;

  when 'getActiveEmail' then
    return to_jsonb(lower(coalesce(auth.jwt()->>'email','')));

  -- ===== ตั้งค่าระบบ =====
  when 'settingGS' then
    perform sms_require_menu('manuLi7');
    for lvl in 1..7 loop
      if a0 ? ('set' || lvl) then
        update sms_settings set value = coalesce(a0->>('set' || lvl), '') where position = lvl;
      end if;
    end loop;
    return 'null'::jsonb;

  when 'selectAgency', 'selectDepartment', 'selectCategory', 'selectUnit' then
    perform sms_me();
    t := case fn when 'selectAgency' then 'sms_agencies' when 'selectDepartment' then 'sms_departments'
                 when 'selectCategory' then 'sms_categories' else 'sms_units' end;
    execute format('select coalesce(jsonb_agg(name order by row_no), ''[]'') from public.%I', t) into r;
    return r;

  -- ===== อ่านข้อมูลคลังวัสดุ =====
  when 'getDataMaterialDB', 'getDataLogMaterial_DB', 'getDataMaterialOrder', 'getDataLogMaterialOrder' then
    me := sms_me();
    if me.level = 'Student' then return '[]'::jsonb; end if;   -- นักศึกษาไม่เห็นข้อมูลคลังวัสดุ
    t := case fn when 'getDataMaterialDB' then 'sms_v_materials' when 'getDataLogMaterial_DB' then 'sms_v_material_logs'
                 when 'getDataMaterialOrder' then 'sms_v_orders' else 'sms_v_order_logs' end;
    execute format('select coalesce(jsonb_agg(to_jsonb(v) order by v._ord), ''[]'') from public.%I v', t) into r;
    return r;

  -- ===== ใบเบิก =====
  when 'saveOrderMaterial' then
    v := sms_mod(a0->>'module');
    me := sms_require_menu(sms_mod_menu(v, 'req'));
    if me.level = 'Student' then raise exception '⚠️ บัญชีนักศึกษาเบิกวัสดุไม่ได้'; end if;
    return to_jsonb(sms_save_order(jsonb_build_object(
      'module', v,
      'requester_uid', coalesce(a0->>'requesterUID',''), 'requester_name', coalesce(a0->>'requesterName',''),
      'details', coalesce(nullif(a0->>'orderDetails',''),'[]')::jsonb,
      'approver1_uid', coalesce(a0->>'approver1_uid',''), 'approver1_name', coalesce(a0->>'approver1_name',''),
      'approver2_uid', coalesce(a0->>'approver2_uid',''), 'approver2_name', coalesce(a0->>'approver2_name',''),
      'total_price', coalesce(a0->>'totalPrice',''))));

  when 'updateOrderMaterial', 'cancelOrderMaterial' then
    me := sms_me();
    v := case fn when 'updateOrderMaterial' then a0->>'datakey' else args->>0 end;
    select * into o from sms_orders where order_id = v;
    if not found then raise exception 'ไม่พบใบเบิก %', v; end if;
    if not (o.requester_uid = me.uid or sms_has_menu(me.level, sms_mod_menu(o.module,'app'))
            or sms_has_menu(me.level, sms_mod_menu(o.module,'stock'))) then
      raise exception '⚠️ แก้ไข/ยกเลิกได้เฉพาะใบเบิกของตนเอง';
    end if;
    if fn = 'cancelOrderMaterial' then
      perform sms_cancel_order(v);
    else
      perform sms_update_order(jsonb_build_object(
        'order_id', v,
        'requester_uid', coalesce(a0->>'requesterUID',''), 'requester_name', coalesce(a0->>'requesterName',''),
        'details', coalesce(nullif(a0->>'orderDetails',''),'[]')::jsonb,
        'approver1_uid', coalesce(a0->>'approver1_uid',''), 'approver1_name', coalesce(a0->>'approver1_name',''),
        'approver2_uid', coalesce(a0->>'approver2_uid',''), 'approver2_name', coalesce(a0->>'approver2_name',''),
        'total_price', coalesce(a0->>'totalPrice','')));
    end if;
    return 'null'::jsonb;

  when 'approveMaterialOrder', 'rejectMaterialOrder' then
    me := sms_me();
    select * into o from sms_orders where order_id = a0->>'orderID';
    if not found then raise exception 'ไม่พบใบเบิก %', a0->>'orderID'; end if;
    lvl := case when coalesce(a0->>'approverLevel','') = '2' then 2 else 1 end;
    if (case lvl when 2 then o.approver2_uid else o.approver1_uid end) = me.uid then
      null;                                          -- ผู้อนุมัติตัวจริง
    elsif me.level in ('SuperAdmin','Admin') and sms_has_menu(me.level, sms_mod_menu(o.module,'app')) then
      acted_uid := me.uid; acted_name := me.fullname;  -- ผู้ดูแลระบบอนุมัติแทน
    else
      raise exception '⚠️ คุณไม่ใช่ผู้อนุมัติของใบเบิกนี้';
    end if;
    if fn = 'approveMaterialOrder' then
      perform sms_approve_order(jsonb_build_object('order_id', o.order_id, 'details', coalesce(a0->'details','[]'::jsonb),
        'total_price', coalesce(a0->>'totalPrice',''), 'approver_level', lvl,
        'acted_by_uid', acted_uid, 'acted_by_name', acted_name));
    else
      perform sms_reject_order(jsonb_build_object('order_id', o.order_id, 'approver_level', lvl,
        'acted_by_uid', acted_uid, 'acted_by_name', acted_name));
    end if;
    return 'null'::jsonb;

  when 'setOrderApprovers' then
    me := sms_me();
    select * into o from sms_orders where order_id = a0->>'orderID';
    if not found then raise exception 'ไม่พบใบเบิก %', a0->>'orderID'; end if;
    if me.level not in ('SuperAdmin','Admin') or not sms_has_menu(me.level, sms_mod_menu(o.module,'app')) then
      raise exception '⚠️ เฉพาะผู้ดูแลระบบเท่านั้นที่กำหนดผู้อนุมัติได้';
    end if;
    a1u := btrim(coalesce(a0->>'approver1_uid','')); a2u := btrim(coalesce(a0->>'approver2_uid',''));
    if a1u <> '' then
      select * into u from sms_users where uid = a1u and is_active;
      if not found then raise exception 'ไม่พบผู้ใช้งาน %', a1u; end if;
      if a1u <> o.approver1_uid and u.level <> 'Admin' then raise exception 'เจ้าหน้าที่คลัง ต้องเป็นผู้ใช้ระดับ Admin'; end if;
      a1n := u.fullname;
    end if;
    if a2u <> '' then
      select * into u from sms_users where uid = a2u and is_active;
      if not found then raise exception 'ไม่พบผู้ใช้งาน %', a2u; end if;
      if a2u <> o.approver2_uid and u.level <> 'SuperAdmin' then raise exception 'หัวหน้าคลัง ต้องเป็นผู้ใช้ระดับ SuperAdmin'; end if;
      a2n := u.fullname;
    end if;
    perform sms_set_approvers(jsonb_build_object('order_id', o.order_id, 'approver1_uid', a1u, 'approver1_name', a1n,
      'approver2_uid', a2u, 'approver2_name', a2n, 'acted_by_name', me.fullname));
    return 'null'::jsonb;

  -- ===== จัดการคลังวัสดุ =====
  when 'setDataMaterialStatus' then
    select * into m from sms_materials where material_id = args->>0;
    if not found then raise exception 'ไม่พบวัสดุ %', args->>0; end if;
    perform sms_require_menu(sms_mod_menu(m.module, 'stock'));
    update sms_materials set is_active = coalesce((args->>1)::boolean, false) where material_id = m.material_id;
    return 'null'::jsonb;

  when 'updateMaterialStock' then
    for v in select distinct coalesce(mm.module,'office') from jsonb_array_elements(coalesce(a0,'[]'::jsonb)) d
               left join sms_materials mm on mm.material_id = d->>'id' loop
      perform sms_require_menu(sms_mod_menu(v, 'stock'));
    end loop;
    perform sms_me();
    perform sms_update_stock(coalesce(a0,'[]'::jsonb));
    return 'null'::jsonb;

  when 'addDataMaterial' then
    v := sms_mod(a0->>'module');
    perform sms_require_menu(sms_mod_menu(v, 'stock'));
    return to_jsonb(sms_add_material(jsonb_build_object(
      'module', v,
      'material_type', coalesce(a0->>'data1',''), 'material_name', coalesce(a0->>'data2',''),
      'qty', coalesce(nullif(a0->>'data3',''),'0'), 'unit', coalesce(a0->>'data4',''),
      'price', coalesce(a0->>'data5',''), 'min_qty', coalesce(a0->>'data6',''), 'max_qty', coalesce(a0->>'data7',''),
      'location', coalesce(a0->>'data8',''), 'description', coalesce(a0->>'data9',''),
      'expire_date', coalesce(sms_iso_or_null(a0->>'data10')::text, ''),
      'picture_url', coalesce(a0->>'imgMat',''))));

  when 'updateDataMaterial' then
    select * into m from sms_materials where material_id = a0->>'datakey';
    if not found then raise exception 'ไม่พบวัสดุ %', a0->>'datakey'; end if;
    perform sms_require_menu(sms_mod_menu(m.module, 'stock'));
    v := coalesce(nullif(a0->>'imgMat',''), m.picture_url, '');
    update sms_materials set
      material_type = coalesce(a0->>'data1',''), material_name = coalesce(a0->>'data2',''),
      qty = coalesce(sms_num_or_null(a0->>'data3'), 0), unit = coalesce(a0->>'data4',''),
      price = sms_num_or_null(a0->>'data5'), min_qty = sms_num_or_null(a0->>'data6'), max_qty = sms_num_or_null(a0->>'data7'),
      location = coalesce(a0->>'data8',''), description = coalesce(a0->>'data9',''),
      expire_date = sms_iso_or_null(a0->>'data10'), last_updated = sms_today(), picture_url = v
    where material_id = m.material_id;
    return jsonb_build_object('result', true, '__trash',
      case when coalesce(m.picture_url,'') <> '' and m.picture_url <> v then jsonb_build_array(m.picture_url) else '[]'::jsonb end);

  when 'setMaterialPicture' then
    -- [QR] ถ่ายรูปรายการจากหน้าต่างสแกน: หน้าเว็บอัปโหลดเข้า Drive แล้วส่งลิงก์มา (ผู้มีสิทธิ์จัดการคลังนั้นเท่านั้น)
    select * into m from sms_materials where material_id = args->>0;
    if not found then raise exception 'ไม่พบวัสดุ %', args->>0; end if;
    perform sms_require_menu(sms_mod_menu(m.module, 'stock'));
    v := coalesce(args->>1, '');
    if v !~ '^https://' then raise exception 'ลิงก์รูปไม่ถูกต้อง'; end if;
    update sms_materials set picture_url = v, last_updated = sms_today() where material_id = m.material_id;
    return jsonb_build_object('result', v, '__trash',
      case when coalesce(m.picture_url,'') <> '' and m.picture_url <> v then jsonb_build_array(m.picture_url) else '[]'::jsonb end);

  when 'delDataMaterial' then
    select * into m from sms_materials where material_id = args->>0;
    if not found then return 'null'::jsonb; end if;
    perform sms_require_menu(sms_mod_menu(m.module, 'stock'));
    delete from sms_materials where material_id = m.material_id;
    return jsonb_build_object('result', null, '__trash', jsonb_build_array(m.picture_url));

  -- ===== ผู้ใช้งาน =====
  when 'getDataUsers' then
    perform sms_me();
    return (select coalesce(jsonb_agg(to_jsonb(x) order by x._ord), '[]') from sms_v_users x);

  when 'getDataLogUsers' then
    perform sms_require_menu('manuLi6');
    return (select coalesce(jsonb_agg(to_jsonb(x) order by x._ord), '[]') from sms_v_user_logs x);

  when 'getDataUsersMenu' then
    perform sms_me();
    return (select coalesce(jsonb_agg(to_jsonb(x) order by x._ord), '[]') from sms_v_users_menu x);

  when 'updateMenuStatus' then
    perform sms_require_menu('manuLi8');
    v := case args->>1 when 'SuperAdmin' then 'super_admin' when 'Admin' then 'admin' when 'SuperUser' then 'super_user'
                       when 'Student' then 'student' else 'user_role' end;
    execute format('update public.sms_users_menu set %I = $1 where menu_item = $2', v)
      using coalesce((args->>2)::boolean, false), args->>0;
    return 'null'::jsonb;

  when 'setUserStatus' then
    perform sms_require_menu('manuLi6');
    update sms_users set is_active = coalesce((args->>1)::boolean, false), updated_at = now() where uid = args->>0;
    return 'null'::jsonb;

  when 'saveUser' then
    perform sms_require_menu('manuLi6');
    return to_jsonb(sms_add_user(jsonb_build_object(
      'username', lower(btrim(coalesce(a0->>'data1',''))), 'fullname', coalesce(a0->>'data3',''),
      'agency', coalesce(a0->>'data4',''), 'department', coalesce(a0->>'data5',''),
      'level', coalesce(nullif(a0->>'data6',''),'User'), 'img_url', coalesce(a0->>'profile',''))));

  when 'editUser' then
    perform sms_require_menu('manuLi6');
    select * into u from sms_users where uid = a0->>'datakey';
    if not found then raise exception 'ไม่พบผู้ใช้งาน %', a0->>'datakey'; end if;
    v := coalesce(nullif(a0->>'profile',''), u.img_url, '');
    update sms_users set username = lower(btrim(coalesce(a0->>'data1',''))), fullname = coalesce(a0->>'data3',''),
      agency = coalesce(a0->>'data4',''), department = coalesce(a0->>'data5',''),
      level = coalesce(nullif(a0->>'data6',''),'User'), img_url = v, updated_at = now()
    where uid = u.uid;
    return jsonb_build_object('result', true, '__trash',
      case when coalesce(u.img_url,'') <> '' and u.img_url <> v then jsonb_build_array(u.img_url) else '[]'::jsonb end);

  when 'delDataUsers' then
    me := sms_require_menu('manuLi6');
    if args->>0 = me.uid then raise exception 'ไม่สามารถลบบัญชีของตนเองได้'; end if;
    select * into u from sms_users where uid = args->>0;
    if not found then return 'null'::jsonb; end if;
    delete from sms_users where uid = u.uid;
    return jsonb_build_object('result', null, '__trash', jsonb_build_array(u.img_url, u.sig_url));

  when 'updateProfile' then
    me := sms_me();
    v := coalesce(a0->>'uploadedUrl','');          -- หน้าเว็บอัปโหลดรูปเข้า Drive ก่อน แล้วส่งลิงก์มา
    if v = '' then return coalesce(a0->'profileNew', 'null'::jsonb); end if;
    update sms_users set img_url = v, updated_at = now() where uid = me.uid;
    return jsonb_build_object('result', v, '__trash',
      case when coalesce(me.img_url,'') <> '' and me.img_url <> v then jsonb_build_array(me.img_url) else '[]'::jsonb end);

  when 'saveUploadSig' then
    me := sms_me();
    v := coalesce(a0->>'uploadedUrl','');
    update sms_users set sig_url = v, updated_at = now() where uid = me.uid;
    return jsonb_build_object('result', v, '__trash',
      case when coalesce(me.sig_url,'') <> '' and me.sig_url <> v then jsonb_build_array(me.sig_url) else '[]'::jsonb end);

  when 'saveSubmitRegister' then
    raise exception 'ระบบปิดการสมัครด้วยตนเองแล้ว กรุณาติดต่อผู้ดูแลระบบเพื่อเพิ่มอีเมล @bcn.ac.th';
  when 'sendForgotPassword' then
    return to_jsonb('ระบบเข้าสู่ระบบด้วยบัญชี Google @bcn.ac.th แล้ว ไม่ต้องใช้รหัสผ่าน'::text);
  when 'changePasswordMember' then
    perform sms_me();
    return to_jsonb('ระบบเข้าสู่ระบบด้วยบัญชี Google แล้ว ไม่ต้องเปลี่ยนรหัสผ่าน'::text);

  -- ===== ตั้งค่าหน่วยงาน/ฝ่าย/หมวดหมู่/หน่วยนับ =====
  when 'getDataBySheet' then
    perform sms_me();
    return sms_lookup_rows(args->>0);
  when 'getDataSetAgency' then perform sms_me(); return sms_lookup_rows('Agency');
  when 'getDataSetDepartment' then perform sms_me(); return sms_lookup_rows('Department');
  when 'getDataSetCategory' then perform sms_me(); return sms_lookup_rows('Category');
  when 'getDataSetUnit' then perform sms_me(); return sms_lookup_rows('Unit');

  when 'addDataSetting', 'updateSetting', 'delDataSetting' then
    v := a0->>'sheetName';
    t := case v when 'Agency' then 'sms_agencies' when 'Department' then 'sms_departments'
                when 'Category' then 'sms_categories' when 'Unit' then 'sms_units' end;
    if t is null then raise exception 'ไม่รู้จักตารางตั้งค่า: %', v; end if;
    perform sms_require_menu(case v when 'Agency' then 'manuLi10' when 'Department' then 'manuLi11'
                                    when 'Category' then 'manuLi12' else 'manuLi13' end);
    v2 := btrim(coalesce(a0->>'data',''));
    if fn = 'addDataSetting' then
      perform sms_add_lookup(t, v2);
    elsif fn = 'updateSetting' then
      execute format('update public.%I set name = $1 where id = $2', t) using v2, (a0->>'key')::int;
    else
      execute format('delete from public.%I where id = $1', t) using (a0->>'key')::int;
    end if;
    return sms_lookup_rows(v);

  else
    raise exception '⚠️ ไม่รู้จักฟังก์ชัน %', fn;
  end case;
end $$;

-- ---------- สิทธิ์ ----------
revoke all on function public.sms_api(text, jsonb) from public;
grant execute on function public.sms_api(text, jsonb) to anon, authenticated;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure::text as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('sms_me','sms_has_menu','sms_require_menu','sms_lookup_rows',
              'sms_user_json','sms_num_or_null','sms_iso_or_null','sms_mod_menu','sms_mod') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- ฟังก์ชันเดิมทั้งหมด: anon/authenticated เรียกตรงไม่ได้ (ต้องผ่าน sms_api)
do $$
declare f record;
begin
  for f in select p.oid::regprocedure::text as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'sms\_%' and p.proname <> 'sms_api' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
