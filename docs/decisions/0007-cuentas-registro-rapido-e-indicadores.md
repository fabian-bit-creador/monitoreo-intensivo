# ADR 0007: cuentas propias, registro rápido e indicadores del curso

- Estado: propuesta (25-12-2026). Se acepta al fusionar el PR que la implementa.
- Complementa: ADR 0004 (espacios personales) y ADR 0006 (cursos personales).

## Contexto

Fabián pidió que la aplicación «ya se pueda utilizar»: crear usuarios fácilmente, registrar una
clase con menos pasos y analizar mejor los monitoreos. La revisión del 25-12-2026 encontró:

1. **Nadie puede crear su cuenta desde la página.** El ingreso solo pide correo y contraseña. El
   servidor sí acepta registros, pero no hay pantalla. Tampoco hay recuperación de contraseña.
2. **Registrar es lento.** Cada estudiante exige abrir la hoja, elegir el estado y, en R, el
   porcentaje. Además, cada guardado vuelve a leer las doce tablas y bloquea los botones hasta
   terminar.
3. **Un toque equivocado no se puede deshacer.** La historia no se borra, así que el error queda.
4. **El análisis es de una clase a la vez.** No responde qué estudiantes necesitan apoyo de manera
   sostenida ni qué aprendizajes no se logran.

## Decisión

### Cuentas

- La pantalla de ingreso suma «Crear cuenta» y «Olvidé mi contraseña», con Supabase Auth. Al
  crearse, cada cuenta recibe su espacio personal (ADR 0004): no hay que habilitar a nadie a mano.
- «Crear cuenta» se oculta si el proyecto tiene cerrado el registro (`disable_signup`).
- La respuesta no revela si un correo ya tiene cuenta.
- La contraseña nueva pide al menos 10 caracteres, como recomienda `docs/activacion-produccion.md`.
- **No se desactiva la confirmación de correo.** Las invitaciones se reclaman por correo verificado:
  sin confirmación, cualquiera podría registrarse con un correo ajeno y tomar su invitación.

**Requisito fuera del código.** El correo incluido en Supabase solo llega a miembros del equipo del
proyecto ([documentación](https://supabase.com/docs/guides/auth/auth-smtp)). Para que cualquier
docente confirme su cuenta se necesita **una** de estas dos opciones: un servicio de correo propio
(SMTP) o el ingreso con Google. Mientras falte, la pantalla lo explica en vez de fallar sin motivo.

### Registro rápido

- Un interruptor «Registro rápido» en la barra de la clase. Con él, se elige un estado (I, R con
  25/50/70/90 %, C o Ausente) y cada toque en un estudiante lo registra. Sin él, todo sigue igual:
  la hoja con observación escrita no cambia.
- «Marcar a los que faltan» aplica el estado elegido a los presentes sin registro, con
  confirmación.
- Cada tarjeta muestra **su propio** estado de guardado. Varios toques se envían en paralelo y
  ninguno bloquea a los demás.
- **Se mantiene la regla de ADR 0002:** la tarjeta cambia de color solo cuando el servidor confirma.
  Mientras tanto muestra «Guardando…».
- La respuesta de `record_observation` y `set_attendance` ya trae la fila confirmada. El repositorio
  la incorpora al estado y **no relee todo**. La relectura periódica cada 45 segundos sigue igual.
- Si falla la red, el registro queda en una lista «Sin guardar» con «Reintentar». Conserva su
  identificador, así que reintentar no lo duplica. La lista vive en memoria: recargar la página la
  pierde, y la aplicación avisa antes de salir.

### Deshacer

- Nueva función `void_observation`: marca la observación con `voided_at` y `voided_by`. **No borra
  la fila.** Solo quien dicta la clase, y solo mientras está en curso.
- La aplicación ignora las observaciones anuladas en métricas, informes y exportaciones.
- Sin la migración aplicada, la app funciona igual y «Deshacer» no aparece.

### Indicadores del curso

- «Informe» pasa a tener dos pestañas: **Esta clase** (lo que ya existía, sin cambios) y **Curso**.
- «Curso» resume las clases **cerradas** del período elegido:

| Indicador | Cálculo |
|---|---|
| Cobertura | Estudiantes observados ÷ presentes, sumados entre clases |
| Logro comprobado | C ÷ observados. No se cuenta como «no logrado» a quien no se observó |
| Requieren inicio | I ÷ observados |
| Asistencia | Presentes ÷ nómina de cada clase |
| Progresión | Pasaron de I a R o C en la clase ÷ quienes estuvieron en I |

- **Aprendizajes:** agrupa las clases por su criterio de éxito. La definición de oportunidades,
  observaciones y evidencia sigue la propuesta de Diego en el PR #20.
- **Estudiantes que requieren apoyo**, con el motivo a la vista. Reglas, en este orden:
  1. terminó en I en sus dos últimas clases observadas;
  2. ningún C en sus tres últimas clases observadas;
  3. presente sin ser observado en sus dos o más últimas clases;
  4. ausente en al menos la mitad de las clases del período, con tres clases o más.
- Son reglas fijas y visibles, no una calificación ni una predicción. Con menos de dos clases
  cerradas la vista lo dice y no saca conclusiones.

## Relación con el PR #20

El PR #20 retira el avance 25/50/70/90 % de R. AGENTS.md lo protege, así que esa decisión es de
Fabián y Diego. Esta entrega **conserva** los porcentajes y no modifica la rama de Diego. Sus cambios
de nombres y de exportación se pueden integrar después; los cálculos nuevos están en un archivo
aparte (`course-analytics.ts`) para evitar conflictos.

## Consecuencias

- Una migración pequeña y opcional (`void_observation`). El resto no toca la base.
- Las métricas nuevas son funciones puras con pruebas, independientes de React.
- El registro sin conexión prolongada sigue fuera de alcance.
