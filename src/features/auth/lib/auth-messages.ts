/** Largo mínimo de una contraseña nueva; el servidor puede exigir más. */
export const MIN_PASSWORD_LENGTH = 10;

type AuthFailure = { message?: string; code?: string; status?: number };

/** Mensaje para el docente según el error de Supabase Auth. */
export function authMessage(error: AuthFailure, fallback = "No fue posible continuar. Inténtalo de nuevo.") {
  const code = error.code ?? "";
  const message = error.message ?? "";
  if (code === "invalid_credentials" || /invalid login credentials/i.test(message)) {
    return "Correo o contraseña incorrectos.";
  }
  if (code === "email_not_confirmed" || /email not confirmed/i.test(message)) {
    return "Confirma tu correo antes de ingresar. Revisa también la carpeta de spam.";
  }
  if (code === "email_address_not_authorized" || /not authorized/i.test(message)) {
    return "Todavía no podemos enviar correos a esta dirección. Avisa a administración: falta activar el servicio de correo.";
  }
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || error.status === 429) {
    return "Hubo demasiados intentos. Espera unos minutos y vuelve a intentarlo.";
  }
  if (/error sending/i.test(message)) {
    return "No pudimos enviar el correo. Inténtalo más tarde o avisa a administración.";
  }
  if (code === "email_address_invalid" || code === "validation_failed") return "Revisa que el correo esté bien escrito.";
  if (code === "same_password") return "La contraseña nueva debe ser distinta de la anterior.";
  if (code === "weak_password") {
    return "La contraseña es débil. Usa más caracteres y combina letras, números y símbolos.";
  }
  if (code === "signup_disabled") return "El registro está cerrado. Pide a administración que cree tu cuenta.";
  if (code === "session_not_found" || code === "session_expired") return "El enlace venció. Pide uno nuevo.";
  if (/fetch|network|load failed/i.test(message)) return "No hay conexión con el servidor. Inténtalo de nuevo.";
  return fallback;
}

/** Qué le falta a una contraseña nueva, o null si sirve. */
export function passwordProblem(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) return `Usa al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  if (new Set(password).size < 4) return "Evita repetir siempre los mismos caracteres.";
  return null;
}

/**
 * Error que Supabase deja en la dirección al volver de un enlace o de Google.
 * `search` y `hash` como en window.location.
 */
export function returnMessage(search: string, hash: string) {
  const query = new URLSearchParams(search);
  const params = query.has("error") || query.has("error_description")
    ? query
    : new URLSearchParams(hash.replace(/^#/, ""));
  const code = params.get("error_code") ?? "";
  const description = params.get("error_description") ?? params.get("error");
  if (!description) return "";
  if (code === "otp_expired" || /expired|invalid/i.test(description)) {
    return "El enlace venció o ya se usó. Si confirmabas tu correo, prueba a ingresar; si recuperabas tu contraseña, pide otro enlace.";
  }
  if (code === "access_denied" || /denied/i.test(description)) return "Se canceló el ingreso.";
  return `No fue posible ingresar: ${description}`;
}

/**
 * El código del enlace no se pudo canjear: suele pasar al abrir el correo en
 * otro navegador. Confirmar el correo funciona igual; recuperar, no.
 */
export const OTHER_BROWSER_MESSAGE =
  "Si confirmabas tu correo, ya puedes ingresar. Si recuperabas tu contraseña, abre el enlace en el mismo navegador donde lo pediste.";
