import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asUser, createCourse, createTestDatabase, createUser, personalSpaceOf, rpc, visible, type TestDatabase } from "./db";

// ADR 0008: planes por espacio, límites que no quitan acceso y equipo del establecimiento.

let db: TestDatabase;
let duenia: string;
let docente: string;
let directora: string;
let espacio: string;

const ROSTER = [{ number: 1, fullName: "Ana Ficticia Uno" }];
const curso = (name: string, user = docente, space = espacio) => createCourse(db.pool, user, space, name, ROSTER);

type Summary = {
  platformAdmin: boolean;
  plan: { code: string; name: string; source: string; schoolName: string | null; maxCourses: number | null; endsOn: string | null } | null;
  activeCourses: number;
  expired: { name: string; endedOn: string } | null;
  paymentInstructions: string;
};
const myPlan = async (user: string) => (await rpc<{ my_plan: Summary }>(db.pool, user, "my_plan"))[0].my_plan;

type PlanInput = { code: string; name?: string; published?: boolean; maxCourses?: number | null; seats?: number | null; monthly?: number | null; url?: string | null };
const savePlan = ({ code, name = code, published = true, maxCourses = null, seats = null, monthly = null, url = null }: PlanInput, user = duenia) => (
  rpc(db.pool, user, "save_plan", [code, name, "Texto", published, maxCourses, seats, monthly, null, url, null])
);

async function request(user: string, plan: string, extra: { school?: string | null; institution?: string | null; seats?: number | null; id?: string } = {}) {
  const [row] = await rpc<{ id: string; status: string }>(db.pool, user, "request_plan", [
    extra.id ?? randomUUID(), plan, "month", extra.school ?? null, extra.institution ?? null, extra.seats ?? null, "Mensaje ficticio",
  ]);
  return row;
}
const approve = (id: string, endsOn: string | null = null, seats: number | null = null) => (
  rpc(db.pool, duenia, "resolve_plan_request", [id, true, endsOn, seats, "Listo"])
);
const day = async (offset: number) => (
  (await db.pool.query("select (app.today() + $1::integer)::text as day", [offset])).rows[0].day as string
);
async function institutionOf(user: string) {
  const { rows } = await db.pool.query(
    "select s.id from public.schools s join public.school_memberships m on m.school_id = s.id where s.kind = 'institution' and m.user_id = $1", [user],
  );
  return rows[0].id as string;
}

type Team = { seats: number | null; seatsUsed: number; members: Array<{ userId: string; email: string; role: string; active: boolean }>; invitations: Array<{ id: string; email: string }> };
const team = async (user: string, school: string) => (await rpc<{ team_of: Team }>(db.pool, user, "team_of", [school]))[0].team_of;

type Call = { user: string; name: string; args: unknown[] };

/** La segunda llamada empieza cuando la primera ya escribió, pero aún no confirma. */
async function overlapping(first: Call, second: Call) {
  let pending: Promise<PromiseSettledResult<unknown>[]> | undefined;
  await asUser(db.pool, first.user, async (client) => {
    const params = first.args.map((_, index) => `$${index + 1}`).join(", ");
    await client.query(`select * from public.${first.name}(${params})`, first.args);
    pending = Promise.allSettled([rpc(db.pool, second.user, second.name, second.args)]);
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
  const [result] = await pending!;
  return result.status === "rejected" ? String(result.reason) : "aceptada";
}

let counter = 0;
beforeAll(async () => {
  db = await createTestDatabase();
});
beforeEach(async () => {
  // Cada caso parte con cuentas nuevas y los planes sin publicar.
  counter += 1;
  [duenia, docente, directora] = await Promise.all(["duenia", "docente", "directora"].map((name) => createUser(db.pool, `${name}${counter}@ficticio.cl`)));
  espacio = await personalSpaceOf(db.pool, docente);
  await db.pool.query("insert into public.platform_admins (user_id) values ($1)", [duenia]);
  await db.pool.query("update public.plans set published = false, max_courses = null, seats = null, monthly_price = null");
});
afterAll(async () => {
  await db?.drop();
});

describe("al aplicar la migración", () => {
  it("nada cambia: sin planes a la vista ni límites", async () => {
    expect(await visible(db.pool, docente, "plans")).toBe(0);
    expect(await myPlan(docente)).toMatchObject({ plan: null, platformAdmin: false, activeCourses: 0 });
    for (const name of ["Uno", "Dos", "Tres", "Cuatro"]) await curso(name);
    expect(await myPlan(docente)).toMatchObject({ plan: null, activeCourses: 4 });
  });

  it("los planes de ejemplo vienen sin precio", async () => {
    const { rows } = await db.pool.query("select code from public.plans where monthly_price is not null or yearly_price is not null or published");
    expect(rows).toEqual([]);
  });
});

describe("límite de cursos", () => {
  it("rige al crear y al recuperar, sin quitar los cursos que ya existen", async () => {
    const first = await curso("Uno");
    await curso("Dos");
    await curso("Tres");
    await savePlan({ code: "gratis", maxCourses: 2 });

    expect(await visible(db.pool, docente, "courses")).toBe(3);
    await expect(curso("Cuatro")).rejects.toThrow("Tu plan permite 2 cursos vigentes");
    await rpc(db.pool, docente, "set_course_archived", [first.courseId, true]);
    await expect(rpc(db.pool, docente, "set_course_archived", [first.courseId, false])).rejects.toThrow("Tu plan permite 2 cursos");
    // Editar un curso vigente no cuenta como crear.
    const { rows } = await db.pool.query("select id from public.courses where name = 'Dos' and created_by = $1", [docente]);
    await rpc(db.pool, docente, "update_course_details", [rows[0].id, "Dos renovado", 2026]);
  });

  it("dos creaciones simultáneas no superan el límite", async () => {
    await savePlan({ code: "gratis", maxCourses: 1 });
    const create = (name: string): Call => ({
      user: docente, name: "create_course", args: [espacio, name, 2026, JSON.stringify(ROSTER), []],
    });
    expect(await overlapping(create("A"), create("B"))).toContain("Tu plan permite 1 curso vigente");
    expect((await myPlan(docente)).activeCourses).toBe(1);
  });

  it("un plan pagado reemplaza al gratuito y, al vencer, se vuelve a él conservando los cursos", async () => {
    await savePlan({ code: "gratis", maxCourses: 1 });
    await savePlan({ code: "docente", name: "Docente", maxCourses: 3 });
    await curso("Uno");
    await approve((await request(docente, "docente")).id, await day(30));
    await curso("Dos");
    await curso("Tres");
    await expect(curso("Cuatro")).rejects.toThrow("3 cursos");
    expect(await myPlan(docente)).toMatchObject({ plan: { code: "docente", source: "personal", maxCourses: 3 }, expired: null });

    await rpc(db.pool, duenia, "update_subscription", [espacio, "docente", null, await day(-1)]);
    expect(await myPlan(docente)).toMatchObject({ plan: { code: "gratis", source: "free" }, activeCourses: 3, expired: { name: "Docente" } });
    expect(await visible(db.pool, docente, "courses")).toBe(3);
    await expect(curso("Cuatro")).rejects.toThrow("Tu plan permite 1 curso vigente.");
  });

  it("el último día todavía está vigente", async () => {
    await savePlan({ code: "docente" });
    await approve((await request(docente, "docente")).id, await day(0));
    expect((await myPlan(docente)).plan?.code).toBe("docente");
  });
});

describe("solicitudes", () => {
  it("solo planes publicados y pagados, una pendiente a la vez, y repetir el envío no duplica", async () => {
    await expect(request(docente, "docente")).rejects.toThrow("no está disponible");
    await savePlan({ code: "gratis" });
    await savePlan({ code: "docente" });
    await expect(request(docente, "gratis")).rejects.toThrow("no está disponible");
    const id = randomUUID();
    await request(docente, "docente", { id });
    expect((await request(docente, "docente", { id })).id).toBe(id);
    await expect(request(directora, "docente", { id })).rejects.toThrow("ya está en uso");
    await expect(request(docente, "docente")).rejects.toThrow("pendiente");
    expect(await visible(db.pool, docente, "plan_requests")).toBe(1);
    expect(await visible(db.pool, directora, "plan_requests")).toBe(0);

    await expect(rpc(db.pool, directora, "cancel_plan_request", [id])).rejects.toThrow("ya no está pendiente");
    await rpc(db.pool, docente, "cancel_plan_request", [id]);
    await expect(approve(id)).rejects.toThrow("ya no está pendiente");
    await request(docente, "docente");
  });

  it("rechazar no activa nada y deja la respuesta a la vista", async () => {
    await savePlan({ code: "docente" });
    const { id } = await request(docente, "docente");
    await rpc(db.pool, duenia, "resolve_plan_request", [id, false, null, null, "Falta el comprobante"]);
    expect((await myPlan(docente)).plan).toBeNull();
    const rows = await asUser(db.pool, docente, async (client) => (await client.query("select status, reply from public.plan_requests")).rows);
    expect(rows).toEqual([{ status: "rejected", reply: "Falta el comprobante" }]);
  });

  it("aprobar un establecimiento lo crea y deja a quien lo pidió a cargo; renovar usa el mismo", async () => {
    await savePlan({ code: "establecimiento", name: "Establecimiento", seats: 5 });
    await expect(request(directora, "establecimiento")).rejects.toThrow("nombre del establecimiento");
    await approve((await request(directora, "establecimiento", { institution: " Colegio Ficticio ", seats: 3 })).id, await day(10));
    const school = await institutionOf(directora);
    expect(await team(directora, school)).toMatchObject({ seats: 3, seatsUsed: 1, members: [{ role: "admin", active: true }] });
    expect((await myPlan(directora)).plan).toMatchObject({ source: "institution", schoolName: "Colegio Ficticio" });

    await expect(request(docente, "establecimiento", { school })).rejects.toThrow("Solo la administración");
    await approve((await request(directora, "establecimiento", { school, seats: 8 })).id, await day(365));
    const { rows } = await db.pool.query("select count(*)::int as n from public.schools where name = 'Colegio Ficticio'");
    expect(rows[0].n).toBe(1);
    expect((await team(directora, school)).seats).toBe(8);
  });
});

describe("renovación", () => {
  const pendingEnd = async (id: string) => (
    (await rpc<{ id: string; current_ends_on: string | null }>(db.pool, duenia, "platform_requests")).find((row) => row.id === id)?.current_ends_on
  );

  it("informa hasta cuándo está vigente el mismo plan, para no perder días pagados", async () => {
    await savePlan({ code: "docente" });
    await savePlan({ code: "establecimiento" });
    const first = await request(docente, "docente");
    expect(await pendingEnd(first.id)).toBeNull();
    await approve(first.id, await day(12));
    expect(await pendingEnd((await request(docente, "docente")).id)).not.toBeNull();
    // Un establecimiento nuevo no hereda la vigencia del plan personal.
    await rpc(db.pool, docente, "cancel_plan_request", [(await asUser(db.pool, docente, async (client) => (
      await client.query("select id from public.plan_requests where status = 'pending'")
    ).rows))[0].id]);
    expect(await pendingEnd((await request(docente, "establecimiento", { institution: "Colegio Aparte" })).id)).toBeNull();
  });
});

describe("administración de la plataforma", () => {
  it("no la obtiene una administración de establecimiento ni se puede autoasignar", async () => {
    const { rows } = await db.pool.query("select public.bootstrap_school('Colegio Aparte', $1) as id", [directora]);
    void rows;
    for (const [name, args] of [
      ["platform_requests", []],
      ["platform_subscriptions", []],
      ["save_plan", ["docente", "X", "", true, null, null, 1, null, null, null]],
      ["save_payment_instructions", ["X"]],
      ["resolve_plan_request", [randomUUID(), true, null, null, ""]],
      ["update_subscription", [espacio, "docente", null, null]],
    ] as Array<[string, unknown[]]>) {
      await expect(rpc(db.pool, directora, name, args), name).rejects.toThrow("Solo la administración de la plataforma");
      await expect(rpc(db.pool, null, name, args), name).rejects.toThrow("permission denied");
    }
    await expect(asUser(db.pool, docente, (client) => client.query("insert into public.platform_admins (user_id) values ($1)", [docente]))).rejects.toThrow("permission denied");
  });

  it("nadie escribe directamente en las tablas nuevas ni lee las ajenas", async () => {
    for (const table of ["plans", "plan_requests", "subscriptions", "platform_settings", "platform_admins"]) {
      await expect(asUser(db.pool, docente, (client) => client.query(`delete from public.${table}`)), table).rejects.toThrow("permission denied");
    }
    for (const table of ["subscriptions", "platform_settings", "platform_admins"]) {
      await expect(visible(db.pool, docente, table), table).rejects.toThrow("permission denied");
    }
    await expect(visible(db.pool, null, "plans")).rejects.toThrow("permission denied");
    await expect(rpc(db.pool, docente, "bootstrap_school", ["X", docente])).rejects.toThrow("permission denied");
  });

  it("ve solicitudes y suscripciones, pero no cursos ni estudiantes de otros", async () => {
    await savePlan({ code: "docente" });
    await curso("Privado");
    await approve((await request(docente, "docente")).id, await day(5));
    await savePlan({ code: "establecimiento" });
    await request(directora, "establecimiento", { institution: "Colegio Nuevo" });

    const requests = await rpc<{ status: string; institution_name: string | null; requester_email: string }>(db.pool, duenia, "platform_requests");
    expect(requests[0]).toMatchObject({ status: "pending", institution_name: "Colegio Nuevo", requester_email: `directora${counter}@ficticio.cl` });
    const subscriptions = await rpc<{ school_id: string; contact_email: string }>(db.pool, duenia, "platform_subscriptions");
    expect(subscriptions.find((row) => row.school_id === espacio)).toMatchObject({ contact_email: `docente${counter}@ficticio.cl` });
    expect(await visible(db.pool, duenia, "courses")).toBe(0);
    expect(await visible(db.pool, duenia, "students")).toBe(0);
  });

  it("valida precios y enlaces de pago", async () => {
    await expect(savePlan({ code: "docente", monthly: 0 })).rejects.toThrow("Revisa los datos del plan");
    await expect(savePlan({ code: "docente", url: "javascript:alert(1)" })).rejects.toThrow("Revisa los datos del plan");
    await expect(savePlan({ code: "gratis", monthly: 5000 })).rejects.toThrow("Revisa los datos del plan");
    await expect(savePlan({ code: "no-existe" })).rejects.toThrow("no existe");
    await savePlan({ code: "docente", monthly: 5000, url: "https://pago.ficticio.cl/abc" });
    await expect(rpc(db.pool, duenia, "update_subscription", [espacio, "docente", null, null])).rejects.toThrow("no tiene un plan");
    await expect(rpc(db.pool, duenia, "update_subscription", [espacio, "establecimiento", null, null])).rejects.toThrow("no corresponde");
  });
});

describe("equipo del establecimiento", () => {
  async function school(seats: number | null) {
    await savePlan({ code: "gratis", maxCourses: 1 });
    await savePlan({ code: "establecimiento", seats, maxCourses: null });
    await approve((await request(directora, "establecimiento", { institution: `Colegio ${counter}` })).id);
    return institutionOf(directora);
  }
  const invite = (id: string, email: string, role = "teacher") => rpc(db.pool, directora, "invite_member", [id, email, role]);

  it("quien acepta recibe el plan del establecimiento, y lo pierde al desactivarlo sin perder sus cursos", async () => {
    const id = await school(null);
    await invite(id, `docente${counter}@ficticio.cl`);
    expect((await myPlan(docente)).plan?.source).toBe("free");
    await rpc(db.pool, docente, "claim_invitations");
    expect((await myPlan(docente)).plan).toMatchObject({ source: "institution", maxCourses: null });
    await curso("Uno");
    await curso("Dos");
    // La privacidad del ADR 0006 no cambia.
    expect(await visible(db.pool, directora, "courses")).toBe(0);

    await rpc(db.pool, directora, "update_member", [id, docente, "teacher", false]);
    expect((await myPlan(docente)).plan?.source).toBe("free");
    expect(await visible(db.pool, docente, "courses")).toBe(2);
    await expect(curso("Tres")).rejects.toThrow("1 curso");
  });

  it("respeta los cupos contando invitaciones, aunque lleguen a la vez", async () => {
    const id = await school(3);
    await invite(id, `a${counter}@ficticio.cl`);
    const call = (name: string): Call => ({
      user: directora, name: "invite_member", args: [id, `${name}${counter}@ficticio.cl`, "teacher"],
    });
    expect(await overlapping(call("b"), call("c"))).toContain("3 cupos ocupados");
    const { invitations, seatsUsed } = await team(directora, id);
    expect([invitations.length, seatsUsed]).toEqual([2, 3]);
    // Repetir una invitación pendiente no ocupa otro cupo; cancelarla libera el suyo.
    await invite(id, invitations[0].email, "coordinator");
    await rpc(db.pool, directora, "cancel_invitation", [invitations[0].id]);
    await invite(id, `docente${counter}@ficticio.cl`);
    await rpc(db.pool, docente, "claim_invitations");
    expect((await team(directora, id)).seatsUsed).toBe(3);

    await rpc(db.pool, directora, "update_member", [id, docente, "teacher", false]);
    await invite(id, `e${counter}@ficticio.cl`);
    await expect(rpc(db.pool, directora, "update_member", [id, docente, "teacher", true])).rejects.toThrow("3 cupos ocupados");
  });

  it("siempre queda alguien a cargo, y solo la administración gestiona el equipo", async () => {
    const id = await school(null);
    await expect(rpc(db.pool, directora, "update_member", [id, directora, "teacher", true])).rejects.toThrow("tu propio rol");
    await invite(id, `docente${counter}@ficticio.cl`);
    const { invitations } = await team(directora, id);
    await expect(rpc(db.pool, docente, "cancel_invitation", [invitations[0].id])).rejects.toThrow("Solo la administración");
    await rpc(db.pool, docente, "claim_invitations");
    await expect(team(docente, id)).rejects.toThrow("Solo la administración");
    await expect(rpc(db.pool, docente, "update_member", [id, directora, "teacher", false])).rejects.toThrow("Solo la administración");
    await expect(team(duenia, id)).rejects.toThrow("Solo la administración");
    await expect(team(docente, espacio)).rejects.toThrow("Solo la administración");

    await rpc(db.pool, directora, "update_member", [id, docente, "admin", true]);
    expect(await overlapping(
      { user: directora, name: "update_member", args: [id, docente, "teacher", true] },
      { user: docente, name: "update_member", args: [id, directora, "teacher", true] },
    )).toContain("Solo la administración");
  });
});
