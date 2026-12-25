import { callRpc } from "@/features/plans/lib/plans-service";

// Equipo de un establecimiento (ADR 0008). Solo lo gestiona su administración.

export type TeamRole = "admin" | "coordinator" | "teacher";

export const TEAM_ROLES: Array<{ id: TeamRole; label: string }> = [
  { id: "teacher", label: "Docente" },
  { id: "coordinator", label: "Coordinación" },
  { id: "admin", label: "Administración" },
];

export type TeamMember = { userId: string; name: string; email: string; role: TeamRole; active: boolean };
export type TeamInvitation = { id: string; email: string; role: TeamRole };
export type Team = { seats: number | null; seatsUsed: number; members: TeamMember[]; invitations: TeamInvitation[] };

export const loadTeam = (schoolId: string) => callRpc<Team>("team_of", { p_school_id: schoolId }, "read");

export const inviteMember = (schoolId: string, email: string, role: TeamRole) => (
  callRpc("invite_member", { p_school_id: schoolId, p_email: email, p_role: role })
);

export const cancelInvitation = (id: string) => callRpc("cancel_invitation", { p_id: id });

export const updateMember = (schoolId: string, userId: string, role: TeamRole, active: boolean) => (
  callRpc("update_member", { p_school_id: schoolId, p_user_id: userId, p_role: role, p_active: active })
);
