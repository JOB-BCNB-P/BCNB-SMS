-- 12_lab_location_minmax.sql — ที่เก็บ + ขั้นต่ำ/ขั้นสูง ของวัสดุวิทยาศาสตร์การแพทย์และเวชภัณฑ์ที่ไม่ใช่ยา (รันแล้ว 17 ธ.ค. 2569)
update sms_materials
   set location = 'ห้องปฏิบัติการพยาบาล ชั้น 4 อาคารศูนย์การเรียนรู้',
       min_qty = 10, max_qty = 300, last_updated = sms_today()
 where module in ('medsci', 'nondrug');
