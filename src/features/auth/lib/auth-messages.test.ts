import { describe, expect, it } from "vitest";
import { authMessage, MIN_PASSWORD_LENGTH, passwordProblem, returnMessage } from "./auth-messages";

describe("mensajes de ingreso y registro", () => {
  it("explica que falta el servicio de correo cuando Supabase solo envía al equipo", () => {
    expect(authMessage({ code: "email_address_not_authorized", message: "Email address not authorized" }))
      .toMatch(/servicio de correo/);
  });

  it("reconoce los límites por código y por estado HTTP", () => {
    expect(authMessage({ code: "over_email_send_rate_limit" })).toMatch(/demasiados intentos/);
    expect(authMessage({ status: 429, message: "x" })).toMatch(/demasiados intentos/);
  });

  it("reconoce credenciales incorrectas con y sin código", () => {
    expect(authMessage({ code: "invalid_credentials" })).toBe("Correo o contraseña incorrectos.");
    expect(authMessage({ message: "Invalid login credentials" })).toBe("Correo o contraseña incorrectos.");
  });

  it("no muestra el texto técnico de un error desconocido", () => {
    expect(authMessage({ message: "pq: relation does not exist" }, "No fue posible crear tu cuenta."))
      .toBe("No fue posible crear tu cuenta.");
  });
});

describe("contraseña nueva", () => {
  it("exige un largo mínimo y algo de variedad", () => {
    expect(passwordProblem("corta")).toContain(String(MIN_PASSWORD_LENGTH));
    expect(passwordProblem("aaaaaaaaaaaa")).toMatch(/repetir/);
    expect(passwordProblem("sala-verde-27")).toBeNull();
  });
});

describe("al volver de un enlace", () => {
  it("sin error no muestra nada, aunque la dirección traiga otros datos", () => {
    expect(returnMessage("?code=abc", "")).toBe("");
    expect(returnMessage("", "")).toBe("");
  });

  it("explica un enlace vencido, venga en la consulta o en el fragmento", () => {
    const expected = /venció o ya se usó/;
    expect(returnMessage("?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid", "")).toMatch(expected);
    expect(returnMessage("", "#error=access_denied&error_code=otp_expired&error_description=x")).toMatch(expected);
  });

  it("si la persona cancela en Google, no lo presenta como una falla", () => {
    expect(returnMessage("?error=access_denied&error_description=The+user+denied+access", "")).toBe("Se canceló el ingreso.");
  });
});
