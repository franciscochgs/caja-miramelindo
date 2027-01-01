-- Quita las correcciones. OJO: borra las que se hayan aprobado (lo anotado por el cajero y lo marcado como facturado no se toca).
drop function if exists public.caja_revision(text, integer, text, date), public.caja_corregir(text, integer, text, date, jsonb),
  public.caja_deshacer(text, integer, text, bigint, text), public.caja_correcciones(text, integer, text, date, date),
  caja._revisable(date), caja._cobros_dia(date), caja._contifico_cobros(date), caja._ajuste_vigente(bigint);
drop table if exists caja.ajustes_deshechos, caja.ajustes;
