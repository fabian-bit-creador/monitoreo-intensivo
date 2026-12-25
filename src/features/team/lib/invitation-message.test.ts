import { expect, it } from "vitest";
import { invitationMessage } from "./invitation-message";

it("la invitación indica con qué correo crear la cuenta y dónde", () => {
  const message = invitationMessage("Colegio Ficticio", "docente@ficticio.cl", "https://ejemplo.cl/?crear-cuenta");
  expect(message).toContain("Colegio Ficticio");
  expect(message).toContain("(docente@ficticio.cl): https://ejemplo.cl/?crear-cuenta");
});
