# ADR 0008: equipo del establecimiento y planes

- Estado: propuesta (pendiente de aprobación de Fabián y Diego)
- Fecha: 2026-12-25
- Depende de: ADR 0006 (cursos privados) y ADR 0007 (cuentas propias)

## Contexto

Con el ADR 0007 un docente crea su cuenta solo. Falta lo necesario para ofrecer la herramienta:

- un establecimiento no tiene dónde invitar a sus docentes; las invitaciones existen en la base, pero
  no en la app;
- no hay planes, ni forma de pedir uno, ni de activarlo.

## Decisiones

### Un plan pertenece a un espacio

- Una suscripción se asigna a un **espacio**: el personal de un docente o un establecimiento.
- El plan de un establecimiento cubre a sus miembros activos. El de un espacio personal, solo a su
  dueño.
- Si varios aplican, rige el pagado; entre pagados, el que permite más cursos.

### Qué se limita

- **Cursos vigentes** (no archivados) del espacio personal de cada docente, y **cupos** de un
  establecimiento (miembros activos más invitaciones pendientes).
- El límite se aplica en la base, al crear o recuperar un curso. **Nunca quita acceso a lo que ya
  existe**: con un plan vencido se siguen viendo y registrando los cursos vigentes; solo no se pueden
  agregar otros sobre el límite.
- Sin plan gratuito publicado no hay límite para nadie. Es el estado inicial: **aplicar la migración no
  cambia nada para las cuentas actuales**.

### Precios

- La migración deja tres planes de ejemplo **sin publicar y sin precio**: Gratis, Docente y
  Establecimiento. El precio, los límites y la publicación los define la administración de la
  plataforma desde la app. Un plan publicado sin precio muestra «Consultar».

### Cobro

- Primera versión con **activación manual**: el docente o establecimiento solicita un plan, ve las
  instrucciones de pago (transferencia u orden de compra) o abre un enlace de pago, y la
  administración activa el plan al confirmar el pago.
- La app no recibe ni guarda datos de tarjetas ni claves de pago.
- Un cobro automático requiere elegir una pasarela y agregar código de servidor con su clave y su
  confirmación. Será otra decisión; las tablas ya sirven para eso.

### Administración de la plataforma

- Es una lista aparte (`platform_admins`), que **solo se modifica por SQL** en el proyecto de Supabase.
  Ser administración de un establecimiento no da este permiso.
- Ve solicitudes, suscripciones y el nombre y correo de quien solicita. **No ve cursos, estudiantes ni
  registros.**

### Equipo

- La administración de un establecimiento invita por correo y rol, comparte el enlace de registro,
  cancela invitaciones, cambia roles y desactiva miembros. No puede cambiarse a sí misma, así siempre
  queda al menos una persona a cargo.
- La app no envía el correo de invitación: entrega un mensaje listo para copiar. La invitación se
  activa cuando esa persona ingresa con ese correo ya confirmado.
- **Se mantiene el ADR 0006:** la administración no ve los cursos ni los registros de otros docentes.
  Un panel institucional requiere otra decisión, porque trata datos de estudiantes.

## Consecuencias

- Una migración nueva; no modifica tablas ni funciones existentes, salvo dos disparadores que aplican
  los límites en `courses` y `school_invitations`.
- Sin la migración, la app oculta «Plan» y «Equipo». En modo local no aparecen.
- El código queda en `src/features/plans` y `src/features/team`, fuera del estado de monitoreo.
