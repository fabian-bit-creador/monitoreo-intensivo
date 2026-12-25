# Supabase en producción

**Estado: activada el 19-10-2026** (PR #18, Diego). Producción usa el proyecto
`kuqrulqfmpchmmjfellf`, fijado en `next.config.ts` cuando `VERCEL_ENV=production`. Desde el commit
`95d42ce`, esa configuración **reemplaza** las variables del panel de Vercel: cambiar el proyecto de
producción requiere modificar el código.

## Proyectos en uso

| Proyecto | Uso | Esquema |
|---|---|---|
| `kuqrulqfmpchmmjfellf` | Producción | No verificado desde la cuenta de Supabase de esta sesión (está en otra cuenta) |
| `kpgtydpzslxkhwhbjkak` (piloto) | Vistas previas de cada PR (variables de Preview) | Las siete migraciones, verificadas el 25-12-2026 |

Cada proyecto es independiente (su base, su Auth, sus claves): usar uno no afecta a los demás. El
plan Free permite dos proyectos activos por persona dueña o administradora, sumando sus
organizaciones; los pausados no cuentan.

### Consecuencias en las vistas previas

- El 25-12-2026 se aplicaron al piloto `20261018193145_cursos_personales_y_foco`,
  `20261225100000_anular_registro` y `20261225110000_equipo_y_planes`, sin borrar datos de prueba.
  Ya admite crear, editar y archivar cursos, estudiantes foco, deshacer registros, equipo y planes.
- Los planes de ejemplo quedaron sin publicar y sin precio, y nadie administra la plataforma: no hay
  límites para ninguna cuenta. Para probar la venta, ver «Vender planes y formar equipos».
- Las siete se aplicaron por SQL, sin historial de la CLI. Antes de usar el flujo «Migraciones de
  Supabase» → `aplicar` contra el piloto, hay que ejecutar una vez `marcar-aplicadas` con las siete
  versiones; si no, intentaría aplicarlas de nuevo y fallaría.
- El proyecto hiberna cuando pasa un tiempo sin uso. La primera consulta de la app lo despierta (tardó
  7 segundos el 25-12-2026).

### Verificación pendiente en producción

Quien tenga acceso al proyecto `kuqrulqfmpchmmjfellf` debería comprobar cuáles de las siete
migraciones de `supabase/migrations` tiene. El cambio del 25-12-2026 fue solo en el piloto. La
comparación de huellas usada con el piloto (funciones, políticas, permisos, columnas, índices y
restricciones) se puede repetir allí.

## Cuentas de prueba (solo en el piloto)

`docente.prueba.a@…` y `docente.prueba.b@monitoreo-intensivo.invalid`: dominio que nunca recibe
correo, contraseña fuera del repositorio. La cuenta A tiene cursos «Curso ficticio E2E …». No
existen en producción.

## Quien ya tenía datos locales

Activar Supabase no borra ni sube los datos del navegador (`monitoreo-intensivo:v1`); ningún código
de la app los elimina.

- **Con el PR #15:** al abrir la app ve, bajo el ingreso, **«Datos guardados sin cuenta»** con un
  resumen y «Descargar datos de este navegador». Al ingresar, su cuenta empieza vacía y la misma
  tarjeta sigue en Configuración. Quien solo vio la demostración no ve ningún aviso.
- **Hoy, sin el PR #15:** ve el ingreso sin aviso. Sus datos siguen en el navegador, pero no tiene
  dónde descargarlos mientras la app use Supabase.

**Volver atrás:** quitar el bloque de producción de `next.config.ts` (y `NEXT_PUBLIC_DATA_MODE` de
Vercel, si existe) y redesplegar. La app vuelve al modo local con los datos locales intactos.

## Requisitos, por separado

| Requisito | ¿Para qué? | ¿Necesario? |
|---|---|---|
| Site URL y Redirect URLs en el proyecto de producción | Enlaces y redirecciones de Auth hacia el dominio correcto | Sí |
| Proveedor Google (cliente OAuth de Google) | Solo si se ofrece «Continuar con Google»; además permite que un docente cree su cuenta solo | Solo si se elige ese ingreso. Sin Google ni correo propio, las cuentas se crean en el panel (Authentication → Add user → Auto Confirm) |
| Secrets de GitHub (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, variable `SUPABASE_PROJECT_REF`) | Aplicar **futuras** migraciones con el flujo «Migraciones de Supabase», sin pegar SQL | No para usar la app. Sirven para mantener al día el piloto y producción |

## Que cada docente cree su propia cuenta

La app ofrece «Crear cuenta» y «Olvidé mi contraseña» (ADR 0007). El servidor de producción ya acepta
registros con correo confirmado, pero **sin correo propio Supabase solo escribe a los miembros del
equipo del proyecto**: un docente nuevo no recibiría el enlace. Hace falta una de estas dos opciones
en el proyecto `kuqrulqfmpchmmjfellf`:

| Opción | Dónde | Qué se necesita |
|---|---|---|
| Correo propio (SMTP) | Authentication → Emails → SMTP Settings | Un servicio de envío y un dominio verificado. Después, subir el límite por hora en Rate Limits |
| Google | Authentication → Providers → Google | Un cliente OAuth. El botón aparece solo al activarlo |

En ambos casos, en Authentication → URL Configuration:

- **Site URL:** `https://monitoreo-intensivo.vercel.app`
- **Redirect URLs:** `https://monitoreo-intensivo.vercel.app/**`

No conviene apagar «Confirm email»: cualquiera podría crear una cuenta con el correo de otra persona.
Si se desactiva el registro (`Allow new users to sign up`), la app oculta «Crear cuenta» sola.

Para invitar, basta compartir `https://monitoreo-intensivo.vercel.app/?crear-cuenta`.

### Migración de esta entrega

`20261225100000_anular_registro.sql` agrega `voided_at` a las observaciones y la función
`void_observation`. Es opcional para publicar: **sin ella la app funciona igual y solo oculta
«Deshacer»**. No borra ni modifica registros existentes.

## Vender planes y formar equipos

Requiere la migración `20261225110000_equipo_y_planes.sql` (ADR 0008). Al aplicarla **no cambia nada
para las cuentas actuales**: los planes vienen ocultos, sin precio y sin límites. Sin ella, la app
oculta «Plan» y «Equipo».

1. **Definir quién administra la plataforma.** Esa persona crea primero su cuenta en la app. Luego, en
   el editor SQL del proyecto:

   ```sql
   insert into public.platform_admins (user_id)
   select id from auth.users where email = 'correo@ejemplo.cl';
   ```

   Debe responder `INSERT 0 1`. Para quitar el permiso, se borra esa fila.
2. **Configurar los planes** en la app: Configuración → Planes y cobros → Planes. Ahí se escriben
   precios, límites, enlaces de pago e instrucciones de transferencia, y se marca «Publicado».
3. **Activar.** Cada solicitud llega a «Solicitudes». Tras confirmar el pago, «Activar plan» propone la
   fecha de término; si es una renovación anticipada, suma desde el término vigente.

Antes de publicar el plan **Gratis**, conviene revisar cuántos cursos tienen las cuentas actuales: su
límite rige para todas las que no tengan un plan pagado. Nadie pierde cursos; solo no podrá crear ni
recuperar otros sobre el límite.

La app no avisa por correo de solicitudes nuevas ni de vencimientos: hay que revisar «Solicitudes» y
«Activos».

Un plan de establecimiento crea el establecimiento y deja a quien lo pidió en la administración. Esa
persona invita a su equipo desde Configuración → Equipo y comparte el mensaje que entrega la app. No ve
los cursos ni los registros de otros docentes (ADR 0006).

## Protección de contraseñas (plan Free)

En Authentication → Providers → Email de cada proyecto:

- **Largo mínimo:** el valor por defecto es 6. La app pide 10; conviene igualarlo aquí.
- **Caracteres obligatorios:** letras y dígitos, o además mayúsculas, minúsculas y símbolos.
- **Contraseñas filtradas (HaveIBeenPwned):** solo en el plan Pro o superior. No está disponible en
  la organización del piloto (Free). El plan del proyecto de producción depende de su cuenta.

Si se endurecen los requisitos, las cuentas existentes pueden seguir ingresando; según la
documentación de Supabase, el ingreso informa que la contraseña es débil y conviene cambiarla.

## Compilación sin caché de Turbopack

Desde Next.js 16.3, `next build` reutiliza una caché en disco que Vercel restaura entre
despliegues. Una vista previa se publicó con el CSS de la compilación anterior. `next.config.ts`
desactiva esa caché (`turbopackFileSystemCacheForBuild: false`).
