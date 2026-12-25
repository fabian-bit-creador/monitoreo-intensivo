import { APP_NAME } from "@/config/app";

/** Mensaje listo para enviar: la app no manda correos de invitación. */
export function invitationMessage(schoolName: string, email: string, signUpUrl: string) {
  return [
    `Hola. Te invito al equipo de ${schoolName} en ${APP_NAME}.`,
    `Crea tu cuenta con este mismo correo (${email}): ${signUpUrl}`,
    "Si ya tienes cuenta con ese correo, solo ingresa y quedarás en el equipo.",
  ].join("\n");
}
