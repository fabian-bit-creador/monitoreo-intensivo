"use client";

import { FormEvent, useState } from "react";
import { AlertTriangle, Copy, UserPlus, UsersRound, X } from "lucide-react";
import { SIGN_UP_PARAM } from "@/features/auth/lib/sign-up-link";
import type { RemoteAccount } from "@/features/monitoring/repositories";
import { invitationMessage } from "@/features/team/lib/invitation-message";
import {
  cancelInvitation,
  inviteMember,
  loadTeam,
  TEAM_ROLES,
  updateMember,
  type TeamInvitation,
  type TeamMember,
  type TeamRole,
} from "@/features/team/lib/team-service";
import { useAction, useRemote } from "@/lib/use-remote";

type TeamCardProps = { school: RemoteAccount["schools"][number]; currentUserId: string };

/** Equipo de un establecimiento. No muestra cursos ni registros (ADR 0006). */
export function TeamCard({ school, currentUserId }: TeamCardProps) {
  const { data: team, error: loadError, reload } = useRemote(() => loadTeam(school.id));
  const { busy, error, run } = useAction();
  const [message, setMessage] = useState<{ email: string; text: string; copied: boolean } | null>(null);

  const apply = (task: () => Promise<unknown>) => run(async () => {
    await task();
    await reload();
  });

  async function share(email: string) {
    const text = invitationMessage(school.name, email, `${window.location.origin}/?${SIGN_UP_PARAM}`);
    const copied = await navigator.clipboard.writeText(text).then(() => true, () => false);
    setMessage({ email, text, copied });
  }

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const email = String(values.get("email") ?? "").trim().toLowerCase();
    if (await apply(() => inviteMember(school.id, email, String(values.get("role")) as TeamRole))) {
      form.reset();
      setMessage({
        email,
        text: invitationMessage(school.name, email, `${window.location.origin}/?${SIGN_UP_PARAM}`),
        copied: false,
      });
    }
  }

  return (
    <article className="card settings-card">
      <div className="card-heading">
        <div><p className="eyebrow">Equipo</p><h2>{school.name}</h2></div>
        <UsersRound size={20} />
      </div>
      {loadError ? <div className="error-banner" role="alert"><AlertTriangle size={17} /> {loadError}</div> : null}
      {team ? (
        <>
          <p className="field-hint">
            {team.seats === null ? `${team.seatsUsed} en el equipo.` : `${team.seatsUsed} de ${team.seats} cupos usados.`}{" "}
            Cada docente ve solo sus propios cursos.
          </p>
          <ul className="team-list">
            {team.members.map((member: TeamMember) => (
              <li key={member.userId} className={member.active ? "" : "inactive"}>
                <div>
                  <strong>{member.name || member.email}</strong>
                  <small>{member.name ? member.email : ""}{member.active ? "" : " · desactivado"}</small>
                </div>
                {member.userId === currentUserId ? <span className="role-badge admin">Tú</span> : (
                  <>
                    <select
                      aria-label={`Rol de ${member.name || member.email}`}
                      value={member.role}
                      disabled={busy || !member.active}
                      onChange={(event) => void apply(() => updateMember(school.id, member.userId, event.target.value as TeamRole, member.active))}
                    >
                      {TEAM_ROLES.map((role) => <option key={role.id} value={role.id}>{role.label}</option>)}
                    </select>
                    <button
                      type="button"
                      className="link-button"
                      disabled={busy}
                      onClick={() => void apply(() => updateMember(school.id, member.userId, member.role, !member.active))}
                    >
                      {member.active ? "Desactivar" : "Reactivar"}
                    </button>
                  </>
                )}
              </li>
            ))}
            {team.invitations.map((item: TeamInvitation) => (
              <li key={item.id}>
                <div>
                  <strong>{item.email}</strong>
                  <small>Invitación pendiente · {TEAM_ROLES.find((role) => role.id === item.role)?.label}</small>
                </div>
                <button type="button" className="link-button" onClick={() => void share(item.email)}>Copiar invitación</button>
                <button type="button" className="icon-button" aria-label={`Cancelar invitación de ${item.email}`} disabled={busy} onClick={() => void apply(() => cancelInvitation(item.id))}>
                  <X size={17} />
                </button>
              </li>
            ))}
          </ul>
          <form className="form-stack team-invite" onSubmit={(event) => void invite(event)}>
            <div className="form-row">
              <label><span>Correo de quien invitas</span><input type="email" name="email" maxLength={254} required /></label>
              <label>
                <span>Rol</span>
                <select name="role">{TEAM_ROLES.map((role) => <option key={role.id} value={role.id}>{role.label}</option>)}</select>
              </label>
            </div>
            <button className="primary-button" disabled={busy}><UserPlus size={17} /> Invitar</button>
          </form>
          {error ? <div className="error-banner" role="alert"><AlertTriangle size={17} /> {error}</div> : null}
          {message ? (
            <div className="plan-request" role="status">
              <strong>{message.copied ? "Invitación copiada" : "Envía esta invitación"}</strong>
              <p className="invitation-text">{message.text}</p>
              <div className="plan-actions">
                <button type="button" className="secondary-button" onClick={() => void share(message.email)}><Copy size={16} /> Copiar</button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </article>
  );
}
