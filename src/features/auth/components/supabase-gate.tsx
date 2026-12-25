"use client";

import { ReactNode, useEffect, useState } from "react";
import { KeyRound, LoaderCircle } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { BrandLockup, BrandMark } from "@/components/layout/brand";
import { APP_NAME } from "@/config/app";
import { authMessage, OTHER_BROWSER_MESSAGE, returnMessage } from "@/features/auth/lib/auth-messages";
import { authOptions, getSupabaseClient } from "@/lib/supabase";
import { LoginScreen } from "./login-screen";
import { NewPasswordForm } from "./new-password-form";

export type AuthSession = {
  userId: string;
  email: string;
  signOut: () => Promise<void>;
  /** Devuelve un mensaje de error, o null si se guardó. */
  changePassword: (password: string) => Promise<string | null>;
};

/** Enlace que abre directamente «Crear cuenta», por ejemplo desde una invitación. */
export const SIGN_UP_PARAM = "crear-cuenta";

const RETURN_KEYS = ["code", "error", "error_code", "error_description", "state", SIGN_UP_PARAM];

/** Lo que trae la dirección al abrir la página, antes de limpiarla. */
function readArrival() {
  if (typeof window === "undefined") return { error: "", signUp: false };
  const { search, hash } = window.location;
  return { error: returnMessage(search, hash), signUp: new URLSearchParams(search).has(SIGN_UP_PARAM) };
}

/** Quita ?code= y los errores de la dirección después de procesarlos. */
function cleanReturnUrl() {
  const url = new URL(window.location.href);
  if (!RETURN_KEYS.some((key) => url.searchParams.has(key)) && !url.hash.includes("error")) return;
  RETURN_KEYS.forEach((key) => url.searchParams.delete(key));
  url.hash = "";
  window.history.replaceState(null, "", url.toString());
}

/** Adónde vuelven los enlaces del correo y Google. */
function returnUrl() {
  return `${window.location.origin}${window.location.pathname}`;
}

type SupabaseGateProps = {
  children: (session: AuthSession) => ReactNode;
  /** Se muestra bajo el formulario de ingreso. */
  loginNotice?: ReactNode;
};

/**
 * Pide iniciar sesión con Supabase Auth y entrega la sesión a la aplicación.
 * La autoría de clases y registros sale de esta cuenta, no de un selector.
 */
export function SupabaseGate({ children, loginNotice }: SupabaseGateProps) {
  const [client] = useState(getSupabaseClient);
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [options, setOptions] = useState({ google: false, signUp: false });
  const [arrival] = useState(readArrival);
  const [linkFailed, setLinkFailed] = useState(false);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    let active = true;
    void client.auth.getSession().then(async ({ data }) => {
      // Sin sesión se esperan las opciones de ingreso: así el formulario no
      // cambia de forma mientras alguien empieza a escribir.
      const available = data.session ? null : await authOptions();
      if (!active) return;
      // Supabase quita ?code= al canjearlo: si sigue ahí, no pudo hacerlo.
      setLinkFailed(!data.session && new URLSearchParams(window.location.search).has("code"));
      if (available) setOptions(available);
      setSession((current) => current ?? data.session);
      cleanReturnUrl();
    });
    const { data } = client.auth.onAuthStateChange((event, next) => {
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      if (event === "SIGNED_OUT") {
        setRecovering(false);
        // Quien abrió la página con la sesión iniciada no las había pedido.
        void authOptions().then((available) => active && setOptions(available));
      }
      // La primera sesión la entrega getSession, junto con las opciones de ingreso.
      if (event !== "INITIAL_SESSION") setSession(next);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  if (session === undefined) {
    return (
      <div className="loading-screen">
        <BrandMark label={APP_NAME} />
        <LoaderCircle className="spin" size={24} />
        <p>Verificando tu sesión…</p>
      </div>
    );
  }

  if (!session) {
    return (
      <LoginScreen
        initialMode={arrival.signUp ? "sign-up" : "sign-in"}
        initialError={arrival.error || (linkFailed ? OTHER_BROWSER_MESSAGE : "")}
        notice={loginNotice}
        onSignIn={async (email, password) => {
          const { error } = await client.auth.signInWithPassword({ email, password });
          return error ? authMessage(error, "No fue posible ingresar. Inténtalo de nuevo.") : null;
        }}
        onSignUp={options.signUp ? async ({ fullName, email, password }) => {
          const { error } = await client.auth.signUp({
            email,
            password,
            options: { data: { full_name: fullName }, emailRedirectTo: returnUrl() },
          });
          return error ? authMessage(error, "No fue posible crear tu cuenta. Inténtalo de nuevo.") : null;
        } : undefined}
        onRecover={async (email) => {
          const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: returnUrl() });
          return error ? authMessage(error, "No fue posible enviar el enlace. Inténtalo de nuevo.") : null;
        }}
        onResend={async (email) => {
          const { error } = await client.auth.resend({ type: "signup", email, options: { emailRedirectTo: returnUrl() } });
          return error ? authMessage(error, "No fue posible reenviar el correo. Inténtalo de nuevo.") : null;
        }}
        onGoogle={options.google ? async () => {
          const { error } = await client.auth.signInWithOAuth({
            provider: "google",
            options: { redirectTo: returnUrl(), queryParams: { prompt: "select_account" } },
          });
          return error ? authMessage(error, "No fue posible ingresar con Google. Inténtalo de nuevo.") : null;
        } : undefined}
      />
    );
  }

  const changePassword = async (password: string) => {
    const { error } = await client.auth.updateUser({ password });
    return error ? authMessage(error, "No fue posible guardar la contraseña. Inténtalo de nuevo.") : null;
  };

  if (recovering) {
    return (
      <div className="loading-screen login-screen">
        <section className="card login-card form-stack">
          <BrandLockup />
          <div>
            <KeyRound size={22} />
            <h1>Elige una contraseña nueva</h1>
            <p>Para la cuenta {session.user.email}. Después entrarás directo a tus cursos.</p>
          </div>
          <NewPasswordForm onSave={changePassword} onDone={() => setRecovering(false)} />
        </section>
      </div>
    );
  }

  return children({
    userId: session.user.id,
    email: session.user.email ?? "",
    signOut: async () => {
      await client.auth.signOut();
    },
    changePassword,
  });
}
