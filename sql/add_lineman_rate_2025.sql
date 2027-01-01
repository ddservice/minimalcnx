-- ค่าบริการ LINE MAN ก่อน 1 ก.ค. 2025 คือ 9.63% (9% + VAT) ตั้งแต่ 1 ก.ค. 2025 คือ 32.1%
-- trigger คำนวณ net_revenue เองเสมอ จึงต้องรู้อัตราตามวันที่ ไม่เช่นนั้นยอดย้อนหลังจะต่ำเกินจริง
-- รันหลัง add_sales_day_edit_grants.sql · รันซ้ำได้ · ตรงกับ lib/gp.js gpRate() ต้องแก้คู่กัน
do $mig$
declare d text := pg_get_functiondef('public.fn_guard_sales_day()'::regprocedure);
  old text := 'round(new.lineman_before_gp * 0.679, 2)';
begin
  if position('2025-07-01' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, old, ''))) / length(old) <> 1 then
    raise exception 'fn_guard_sales_day ไม่ตรงกับที่คาด ไม่ได้แก้อะไร';
  end if;
  execute replace(d, old, 'round(new.lineman_before_gp * case when new.date < date ''2025-07-01'' then 0.9037 else 0.679 end, 2)');
end $mig$;
