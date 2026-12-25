-- Monitoreo Intensivo · equipo del establecimiento y planes (ADR 0008).
--
-- * Un plan se asigna a un espacio: personal o establecimiento.
-- * Mientras el plan gratuito no se publique, no hay límites para nadie:
--   aplicar esta migración no cambia nada para las cuentas actuales.
-- * Un límite nunca quita acceso a cursos o clases existentes.
-- * La administración de la plataforma no ve cursos, estudiantes ni registros.

-- ---------------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------------

-- Solo se modifica desde el editor SQL del proyecto.
create table public.platform_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.plans (
  code text primary key check (code ~ '^[a-z][a-z0-9-]{1,30}$'),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  description text not null default '' check (char_length(description) <= 600),
  audience text not null check (audience in ('personal', 'institution')),
  is_free boolean not null default false,
  position integer not null default 0,
  published boolean not null default false,
  -- Nulo: sin límite.
  max_courses integer check (max_courses between 1 and 500),
  seats integer check (seats between 1 and 5000),
  -- Pesos chilenos. Nulo: «Consultar».
  monthly_price integer check (monthly_price > 0),
  yearly_price integer check (yearly_price > 0),
  monthly_payment_url text check (monthly_payment_url ~ '^https://[^[:space:]]+$' and char_length(monthly_payment_url) <= 500),
  yearly_payment_url text check (yearly_payment_url ~ '^https://[^[:space:]]+$' and char_length(yearly_payment_url) <= 500),
  updated_at timestamptz not null default now(),
  check (not is_free or (audience = 'personal' and monthly_price is null and yearly_price is null))
);
create unique index plans_free_key on public.plans (is_free) where is_free;

create table public.platform_settings (
  id boolean primary key default true check (id),
  payment_instructions text not null default '' check (char_length(payment_instructions) <= 2000)
);

create table public.subscriptions (
  school_id uuid primary key references public.schools (id) on delete cascade,
  plan_code text not null references public.plans (code),
  -- Nulo: los cupos del plan.
  seats integer check (seats between 1 and 5000),
  starts_on date not null,
  -- Último día vigente. Nulo: sin término.
  ends_on date,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.plan_requests (
  id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  plan_code text not null references public.plans (code),
  billing_period text not null check (billing_period in ('month', 'year')),
  school_id uuid references public.schools (id) on delete set null,
  institution_name text check (char_length(btrim(institution_name)) between 1 and 200),
  seats integer check (seats between 1 and 5000),
  message text not null default '' check (char_length(message) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  reply text not null default '' check (char_length(reply) <= 1000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null
);
create unique index plan_requests_pending_key on public.plan_requests (user_id) where status = 'pending';
create index plan_requests_status_idx on public.plan_requests (status, created_at);

insert into public.platform_settings (id) values (true);
insert into public.plans (code, name, description, audience, is_free, position) values
  ('gratis', 'Gratis', 'Para conocer la herramienta.', 'personal', true, 1),
  ('docente', 'Docente', 'Para un docente con varios cursos.', 'personal', false, 2),
  ('establecimiento', 'Establecimiento', 'Para el equipo docente de un establecimiento.', 'institution', false, 3);

-- ---------------------------------------------------------------------------
-- 2. Reglas
-- ---------------------------------------------------------------------------

create function app.today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Santiago')::date;
$$;

create function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins a where a.user_id = auth.uid());
$$;

create function app.require_platform_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := app.require_uid();
begin
  if not app.is_platform_admin() then
    raise exception 'Solo la administración de la plataforma puede hacer esto.' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

-- Plan que rige para una persona: el suyo, el de un establecimiento donde es
-- miembro activo o, si no hay, el gratuito publicado. Ninguna fila: sin límite.
create function app.plan_for(p_user uuid)
returns table (plan_code text, max_courses integer, source text, school_id uuid, ends_on date)
language sql stable security definer set search_path = '' as $$
  select r.plan_code, r.max_courses, r.source, r.school_id, r.ends_on from (
    select s.plan_code, p.max_courses, c.kind as source, s.school_id, s.ends_on
    from public.subscriptions s
    join public.plans p on p.code = s.plan_code
    join public.schools c on c.id = s.school_id
    where s.starts_on <= app.today()
      and (s.ends_on is null or s.ends_on >= app.today())
      and (
        (c.kind = 'personal' and c.owner_id = p_user)
        or (c.kind = 'institution' and exists (
          select 1 from public.school_memberships m
          where m.school_id = c.id and m.user_id = p_user and m.active
        ))
      )
    union all
    select p.code, p.max_courses, 'free', null, null
    from public.plans p where p.is_free and p.published
  ) r
  order by (r.source = 'free'), r.max_courses desc nulls first, r.ends_on desc nulls first
  limit 1;
$$;

-- Cursos vigentes del espacio personal. Solo al crear o recuperar un curso.
create function app.enforce_course_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_max integer;
begin
  if new.archived_at is not null or (tg_op = 'UPDATE' and old.archived_at is null) then
    return new;
  end if;
  -- Bloquea el espacio: dos creaciones a la vez no superan el límite.
  perform 1 from public.schools s
  where s.id = new.school_id and s.kind = 'personal' and s.owner_id = new.created_by
  for update;
  if not found then
    return new;
  end if;
  select p.max_courses into v_max from app.plan_for(new.created_by) p;
  if v_max is not null and v_max <= (
    select count(*) from public.courses c
    where c.school_id = new.school_id and c.archived_at is null and c.id <> new.id
  ) then
    raise exception 'Tu plan permite %. Archiva uno o revisa los planes en Configuración.',
      case when v_max = 1 then '1 curso vigente' else v_max || ' cursos vigentes' end;
  end if;
  return new;
end;
$$;
create trigger courses_enforce_limit
before insert or update of archived_at on public.courses
for each row execute function app.enforce_course_limit();

create function app.seats_of(p_school uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(s.seats, p.seats)
  from public.subscriptions s join public.plans p on p.code = s.plan_code
  where s.school_id = p_school;
$$;

-- Miembros activos más invitaciones pendientes de quienes aún no lo son.
create function app.seats_used(p_school uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select (
    (select count(*) from public.school_memberships m where m.school_id = p_school and m.active)
    + (select count(*) from public.school_invitations i
       where i.school_id = p_school and i.accepted_at is null and not exists (
         select 1 from public.school_memberships m join auth.users u on u.id = m.user_id
         where m.school_id = p_school and m.active and lower(u.email) = i.email
       ))
  )::integer;
$$;

create function app.require_free_seat(p_school uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.schools where id = p_school for update;
  if app.seats_used(p_school) >= app.seats_of(p_school) then
    raise exception 'El plan del establecimiento tiene sus % cupos ocupados.', app.seats_of(p_school);
  end if;
end;
$$;

create function app.enforce_seat_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Repetir una invitación pendiente, o cambiar el rol de un miembro, no usa otro cupo.
  if not exists (
    select 1 from public.school_invitations i
    where i.school_id = new.school_id and i.email = new.email and i.accepted_at is null
  ) and not exists (
    select 1 from public.school_memberships m join auth.users u on u.id = m.user_id
    where m.school_id = new.school_id and m.active and lower(u.email) = new.email
  ) then
    perform app.require_free_seat(new.school_id);
  end if;
  return new;
end;
$$;
create trigger school_invitations_enforce_seats
before insert on public.school_invitations
for each row execute function app.enforce_seat_limit();

-- ---------------------------------------------------------------------------
-- 3. Planes: consulta y solicitud
-- ---------------------------------------------------------------------------

-- Resumen para «Plan» en Configuración.
create function public.my_plan() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := app.require_uid();
  v_plan record;
begin
  select r.*, p.name, s.name as school_name into v_plan
  from app.plan_for(v_uid) r
  join public.plans p on p.code = r.plan_code
  left join public.schools s on s.id = r.school_id;

  return jsonb_build_object(
    'platformAdmin', app.is_platform_admin(),
    'plan', case when v_plan.plan_code is null then null else jsonb_build_object(
      'code', v_plan.plan_code, 'name', v_plan.name, 'source', v_plan.source,
      'schoolName', v_plan.school_name, 'maxCourses', v_plan.max_courses, 'endsOn', v_plan.ends_on
    ) end,
    'activeCourses', (
      select count(*) from public.courses c join public.schools s on s.id = c.school_id
      where s.kind = 'personal' and s.owner_id = v_uid and c.archived_at is null
    ),
    -- Último plan propio vencido, para recordar la renovación.
    'expired', (
      select jsonb_build_object('name', p.name, 'endedOn', x.ends_on)
      from public.subscriptions x
      join public.plans p on p.code = x.plan_code
      join public.schools s on s.id = x.school_id
      where x.ends_on < app.today() and (
        (s.kind = 'personal' and s.owner_id = v_uid) or (s.kind = 'institution' and app.has_role(s.id, array['admin']))
      )
      order by x.ends_on desc limit 1
    ),
    'paymentInstructions', (select payment_instructions from public.platform_settings)
  );
end;
$$;

create function public.request_plan(
  p_id uuid, p_plan_code text, p_period text, p_school_id uuid,
  p_institution_name text, p_seats integer, p_message text
) returns public.plan_requests
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app.require_uid();
  v_plan public.plans;
  v_request public.plan_requests;
begin
  select * into v_request from public.plan_requests where id = p_id;
  if found then
    if v_request.user_id <> v_uid then
      raise exception 'Ese identificador de solicitud ya está en uso.';
    end if;
    return v_request;
  end if;
  select * into v_plan from public.plans where code = p_plan_code and published and not is_free;
  if not found then
    raise exception 'Ese plan no está disponible.';
  end if;
  if v_plan.audience = 'institution' then
    if p_school_id is not null then
      if not app.has_role(p_school_id, array['admin'])
        or not exists (select 1 from public.schools s where s.id = p_school_id and s.kind = 'institution') then
        raise exception 'Solo la administración del establecimiento puede pedir su plan.' using errcode = '42501';
      end if;
    elsif btrim(coalesce(p_institution_name, '')) = '' then
      raise exception 'Escribe el nombre del establecimiento.';
    end if;
  end if;
  begin
    insert into public.plan_requests (
      id, user_id, plan_code, billing_period, school_id, institution_name, seats, message
    ) values (
      p_id, v_uid, p_plan_code, p_period,
      case when v_plan.audience = 'institution' then p_school_id end,
      case when v_plan.audience = 'institution' and p_school_id is null then btrim(p_institution_name) end,
      case when v_plan.audience = 'institution' then p_seats end,
      btrim(coalesce(p_message, ''))
    ) returning * into v_request;
  exception when unique_violation then
    raise exception 'Ya tienes una solicitud pendiente.';
  end;
  return v_request;
end;
$$;

create function public.cancel_plan_request(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.plan_requests
  set status = 'cancelled', resolved_at = now()
  where id = p_id and user_id = app.require_uid() and status = 'pending';
  if not found then
    raise exception 'Esa solicitud ya no está pendiente.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Administración de la plataforma
-- ---------------------------------------------------------------------------

create function public.save_plan(
  p_code text, p_name text, p_description text, p_published boolean,
  p_max_courses integer, p_seats integer, p_monthly_price integer, p_yearly_price integer,
  p_monthly_payment_url text, p_yearly_payment_url text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_platform_admin();
  update public.plans set
    name = btrim(p_name), description = btrim(coalesce(p_description, '')), published = coalesce(p_published, false),
    max_courses = p_max_courses, seats = p_seats,
    monthly_price = p_monthly_price, yearly_price = p_yearly_price,
    monthly_payment_url = nullif(btrim(p_monthly_payment_url), ''),
    yearly_payment_url = nullif(btrim(p_yearly_payment_url), ''),
    updated_at = now()
  where code = p_code;
  if not found then
    raise exception 'Ese plan no existe.';
  end if;
exception when check_violation then
  raise exception 'Revisa los datos del plan: límites y precios mayores que cero, y enlaces que empiecen con https://.';
end;
$$;

create function public.save_payment_instructions(p_text text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_platform_admin();
  update public.platform_settings set payment_instructions = left(btrim(coalesce(p_text, '')), 2000) where id;
end;
$$;

create function public.platform_requests()
returns table (
  id uuid, plan_code text, billing_period text, seats integer, message text, status text, reply text,
  created_at timestamptz, institution_name text, requester_name text, requester_email text,
  current_ends_on date
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_platform_admin();
  return query
  select r.id, r.plan_code, r.billing_period, r.seats, r.message, r.status, r.reply, r.created_at,
    coalesce(s.name, r.institution_name), p.full_name, u.email::text,
    -- Renovación anticipada: el período nuevo parte cuando termina el vigente.
    (select x.ends_on from public.subscriptions x
     where x.plan_code = r.plan_code and x.ends_on >= app.today() and x.school_id = coalesce(
       r.school_id, (select o.id from public.schools o where o.kind = 'personal' and o.owner_id = r.user_id and r.institution_name is null)
     ))
  from public.plan_requests r
  join public.profiles p on p.id = r.user_id
  join auth.users u on u.id = r.user_id
  left join public.schools s on s.id = r.school_id and s.kind = 'institution'
  order by (r.status <> 'pending'), r.created_at desc
  limit 200;
end;
$$;

create function public.platform_subscriptions()
returns table (
  school_id uuid, kind text, holder text, contact_email text, plan_code text,
  seats integer, seats_used integer, starts_on date, ends_on date
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_platform_admin();
  return query
  select x.school_id, s.kind,
    case when s.kind = 'personal' then p.full_name else s.name end,
    u.email::text, x.plan_code, app.seats_of(s.id),
    case when s.kind = 'institution' then app.seats_used(s.id) end, x.starts_on, x.ends_on
  from public.subscriptions x
  join public.schools s on s.id = x.school_id
  left join public.profiles p on p.id = coalesce(s.owner_id, (
    select m.user_id from public.school_memberships m
    where m.school_id = s.id and m.role = 'admin' and m.active order by m.created_at limit 1
  ))
  left join auth.users u on u.id = p.id
  order by x.ends_on nulls last;
end;
$$;

-- Aprueba o rechaza. Al aprobar un plan de establecimiento nuevo, lo crea y
-- deja a quien lo pidió en la administración.
create function public.resolve_plan_request(
  p_id uuid, p_approve boolean, p_ends_on date, p_seats integer, p_reply text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := app.require_platform_admin();
  v_request public.plan_requests;
  v_plan public.plans;
  v_school uuid;
begin
  select * into v_request from public.plan_requests where id = p_id for update;
  if not found or v_request.status <> 'pending' then
    raise exception 'Esa solicitud ya no está pendiente.';
  end if;
  if p_approve then
    if p_ends_on < app.today() then
      raise exception 'La fecha de término ya pasó.';
    end if;
    select * into v_plan from public.plans where code = v_request.plan_code;
    if v_plan.audience = 'personal' then
      v_school := app.ensure_personal_space(v_request.user_id);
    elsif v_request.school_id is not null then
      v_school := v_request.school_id;
    else
      v_school := public.bootstrap_school(v_request.institution_name, v_request.user_id);
    end if;
    insert into public.subscriptions (school_id, plan_code, seats, starts_on, ends_on, updated_by)
    values (v_school, v_plan.code, coalesce(p_seats, v_request.seats), app.today(), p_ends_on, v_admin)
    on conflict (school_id) do update set
      plan_code = excluded.plan_code, seats = excluded.seats, ends_on = excluded.ends_on,
      starts_on = least(public.subscriptions.starts_on, excluded.starts_on),
      updated_by = excluded.updated_by, updated_at = now();
  end if;
  update public.plan_requests set
    status = case when p_approve then 'approved' else 'rejected' end,
    school_id = coalesce(v_school, school_id), reply = left(btrim(coalesce(p_reply, '')), 1000),
    resolved_at = now(), resolved_by = v_admin
  where id = p_id;
end;
$$;

-- Renovar, cambiar de plan o terminar (con una fecha pasada).
create function public.update_subscription(
  p_school_id uuid, p_plan_code text, p_seats integer, p_ends_on date
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := app.require_platform_admin();
begin
  if not exists (
    select 1 from public.plans p join public.schools s on s.kind = p.audience
    where p.code = p_plan_code and s.id = p_school_id and not p.is_free
  ) then
    raise exception 'Ese plan no corresponde a este espacio.';
  end if;
  update public.subscriptions
  set plan_code = p_plan_code, seats = p_seats, ends_on = p_ends_on, updated_by = v_admin, updated_at = now()
  where school_id = p_school_id;
  if not found then
    raise exception 'Ese espacio no tiene un plan asignado.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Equipo del establecimiento
-- ---------------------------------------------------------------------------

create function app.require_team_admin(p_school uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := app.require_uid();
begin
  if not app.has_role(p_school, array['admin'])
    or not exists (select 1 from public.schools s where s.id = p_school and s.kind = 'institution') then
    raise exception 'Solo la administración del establecimiento puede gestionar su equipo.' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

create function public.team_of(p_school_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_team_admin(p_school_id);
  return jsonb_build_object(
    'seats', app.seats_of(p_school_id),
    'seatsUsed', app.seats_used(p_school_id),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'userId', m.user_id, 'name', p.full_name, 'email', u.email, 'role', m.role, 'active', m.active
      ) order by m.active desc, p.full_name, u.email)
      from public.school_memberships m
      join public.profiles p on p.id = m.user_id
      join auth.users u on u.id = m.user_id
      where m.school_id = p_school_id
    ), '[]'::jsonb),
    'invitations', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'role', i.role) order by i.created_at desc)
      from public.school_invitations i where i.school_id = p_school_id and i.accepted_at is null
    ), '[]'::jsonb)
  );
end;
$$;

create function public.cancel_invitation(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
begin
  select school_id into v_school from public.school_invitations where id = p_id and accepted_at is null;
  perform app.require_team_admin(v_school);
  delete from public.school_invitations where id = p_id and accepted_at is null;
end;
$$;

-- Cambia rol o estado. Nadie se cambia a sí mismo, y el bloqueo evita que dos
-- personas se quiten la administración a la vez: siempre queda alguien a cargo.
create function public.update_member(p_school_id uuid, p_user_id uuid, p_role text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_was_active boolean;
begin
  perform 1 from public.schools where id = p_school_id for update;
  if app.require_team_admin(p_school_id) = p_user_id then
    raise exception 'No puedes cambiar tu propio rol. Pídelo a otra persona de administración.';
  end if;
  select active into v_was_active from public.school_memberships
  where school_id = p_school_id and user_id = p_user_id;
  if not found then
    raise exception 'Esa persona no pertenece al establecimiento.';
  end if;
  if p_active and not v_was_active then
    perform app.require_free_seat(p_school_id);
  end if;
  update public.school_memberships set role = p_role, active = p_active
  where school_id = p_school_id and user_id = p_user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Permisos
-- ---------------------------------------------------------------------------

alter table public.platform_admins enable row level security;
alter table public.plans enable row level security;
alter table public.platform_settings enable row level security;
alter table public.subscriptions enable row level security;
alter table public.plan_requests enable row level security;

-- Supabase concede todo por defecto en el esquema public.
revoke all on public.platform_admins, public.plans, public.platform_settings,
  public.subscriptions, public.plan_requests from public, anon, authenticated;
grant select on public.plans, public.plan_requests to authenticated;

create policy "Planes publicados" on public.plans
  for select to authenticated using (published or (select app.is_platform_admin()));
create policy "Solicitudes propias" on public.plan_requests
  for select to authenticated using (user_id = (select auth.uid()));

revoke execute on all functions in schema app from public, anon;
grant execute on function app.is_platform_admin() to authenticated;

revoke execute on function
  public.my_plan(),
  public.request_plan(uuid, text, text, uuid, text, integer, text),
  public.cancel_plan_request(uuid),
  public.save_plan(text, text, text, boolean, integer, integer, integer, integer, text, text),
  public.save_payment_instructions(text),
  public.platform_requests(),
  public.platform_subscriptions(),
  public.resolve_plan_request(uuid, boolean, date, integer, text),
  public.update_subscription(uuid, text, integer, date),
  public.team_of(uuid),
  public.cancel_invitation(uuid),
  public.update_member(uuid, uuid, text, boolean)
from public, anon, authenticated;
grant execute on function
  public.my_plan(),
  public.request_plan(uuid, text, text, uuid, text, integer, text),
  public.cancel_plan_request(uuid),
  public.save_plan(text, text, text, boolean, integer, integer, integer, integer, text, text),
  public.save_payment_instructions(text),
  public.platform_requests(),
  public.platform_subscriptions(),
  public.resolve_plan_request(uuid, boolean, date, integer, text),
  public.update_subscription(uuid, text, integer, date),
  public.team_of(uuid),
  public.cancel_invitation(uuid),
  public.update_member(uuid, uuid, text, boolean)
to authenticated;
