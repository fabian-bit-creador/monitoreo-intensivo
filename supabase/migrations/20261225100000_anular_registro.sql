-- Monitoreo Intensivo · deshacer un registro (ADR 0007).
--
-- Anular no borra: la observación queda en la base con quién y cuándo la anuló,
-- y la aplicación deja de contarla. Solo quien dicta la clase, y solo mientras
-- está en curso. Repetir la operación no cambia nada.

alter table public.observations
  add column voided_at timestamptz,
  add column voided_by uuid references public.profiles (id) on delete set null;

create function public.void_observation(p_observation_id uuid) returns public.observations
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app.require_uid();
  v_observation public.observations;
begin
  select * into v_observation from public.observations where id = p_observation_id;
  -- El mismo mensaje si no existe o es ajena: no revela registros de otros.
  if not found then
    raise exception 'No puedes modificar esta clase.' using errcode = '42501';
  end if;
  perform app.lock_own_active_session(v_observation.session_id);

  update public.observations
  set voided_at = now(), voided_by = v_uid
  where id = p_observation_id and voided_at is null
  returning * into v_observation;
  if v_observation.id is null then
    select * into v_observation from public.observations where id = p_observation_id;
  end if;
  return v_observation;
end;
$$;

revoke all on function public.void_observation(uuid) from public, anon;
grant execute on function public.void_observation(uuid) to authenticated;
