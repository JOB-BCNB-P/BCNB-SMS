-- 11_material_picture.sql — เพิ่มคำสั่ง setMaterialPicture (ถ่ายรูปรายการจากหน้าต่างสแกน QR)
do $p$
declare d text := pg_get_functiondef('public.sms_api(text,jsonb)'::regprocedure);
begin
  if position('setMaterialPicture' in d) > 0 then return; end if;
  d := replace(d, $o$  when 'delDataMaterial' then$o$, $n$  when 'setMaterialPicture' then
    -- [QR] ถ่ายรูปรายการจากหน้าต่างสแกน: หน้าเว็บอัปโหลดเข้า Drive แล้วส่งลิงก์มา (ผู้มีสิทธิ์จัดการคลังนั้นเท่านั้น)
    select * into m from sms_materials where material_id = args->>0;
    if not found then raise exception 'ไม่พบวัสดุ %', args->>0; end if;
    perform sms_require_menu(sms_mod_menu(m.module, 'stock'));
    v := coalesce(args->>1, '');
    if v !~ '^https://' then raise exception 'ลิงก์รูปไม่ถูกต้อง'; end if;
    update sms_materials set picture_url = v, last_updated = sms_today() where material_id = m.material_id;
    return jsonb_build_object('result', v, '__trash',
      case when coalesce(m.picture_url,'') <> '' and m.picture_url <> v then jsonb_build_array(m.picture_url) else '[]'::jsonb end);

  when 'delDataMaterial' then$n$);
  if position('setMaterialPicture' in d) = 0 then raise exception 'patch not applied'; end if;
  execute d;
end $p$;
