import { FormEvent, ReactNode, useState } from "react";
import { AlertTriangle, ArrowLeft, LoaderCircle, LogIn, MailCheck, Send, UserPlus } from "lucide-react";
import { BrandLockup } from "@/components/layout/brand";
import { MIN_PASSWORD_LENGTH, passwordProblem } from "@/features/auth/lib/auth-messages";
import { GoogleButton } from "./google-button";
import { PasswordField } from "./password-field";

export type LoginMode = "sign-in" | "sign-up" | "recover";

export type SignUpInput = { fullName: string; email: string; password: string };

type LoginScreenProps = {
  /** Cada acción devuelve un mensaje de error, o null si resultó. */
  onSignIn: (email: string, password: string) => Promise<string | null>;
  /** Solo si el proyecto acepta cuentas nuevas. */
  onSignUp?: (input: SignUpInput) => Promise<string | null>;
  onRecover: (email: string) => Promise<string | null>;
  onResend: (email: string) => Promise<string | null>;
  /** Solo si Google está activo en Supabase; si resulta, el navegador ya va camino a Google. */
  onGoogle?: () => Promise<string | null>;
  initialMode?: LoginMode;
  initialError?: string;
  /** Aviso bajo el formulario, por ejemplo, datos guardados sin cuenta. */
  notice?: ReactNode;
};

const COPY: Record<LoginMode, { title: string; submit: string }> = {
  "sign-in": { title: "Ingresar", submit: "Ingresar" },
  "sign-up": { title: "Crea tu cuenta", submit: "Crear cuenta" },
  recover: { title: "Recupera tu contraseña", submit: "Enviar enlace" },
};

const INTRO = {
  "sign-in": "Tus cursos, clases y registros quedan asociados a tu cuenta.",
  "sign-up": "Podrás crear tu primer curso apenas confirmes tu correo.",
  recover: "Te enviaremos un enlace para elegir una contraseña nueva.",
} satisfies Record<LoginMode, string>;

export function LoginScreen(props: LoginScreenProps) {
  const { onSignIn, onSignUp, onRecover, onResend, onGoogle, initialMode = "sign-in", initialError = "", notice } = props;
  // El modo pedido puede no estar disponible: se muestra el ingreso.
  const [chosenMode, setMode] = useState<LoginMode>(initialMode);
  const mode = chosenMode === "sign-up" && !onSignUp ? "sign-in" : chosenMode;
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<"sign-up" | "recover" | null>(null);
  const [resent, setResent] = useState(false);

  function changeMode(next: LoginMode) {
    setMode(next);
    setError("");
    setSent(null);
    setPassword("");
  }

  async function run(task: () => Promise<string | null>) {
    setBusy(true);
    setError("");
    const message = await task();
    setBusy(false);
    if (message) setError(message);
    return !message;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = email.trim();
    if (mode === "sign-in") {
      await run(() => onSignIn(address, password));
      return;
    }
    if (mode === "sign-up" && onSignUp) {
      const problem = passwordProblem(password);
      if (problem) {
        setError(problem);
        return;
      }
      if (await run(() => onSignUp({ fullName: fullName.trim(), email: address, password }))) setSent("sign-up");
      return;
    }
    if (await run(() => onRecover(address))) setSent("recover");
  }

  const errorBanner = error
    ? <div className="error-banner" role="alert"><AlertTriangle size={17} /> {error}</div>
    : null;

  if (sent) {
    return (
      <div className="loading-screen login-screen">
        <section className="card login-card form-stack" role="status">
          <BrandLockup />
          <div className="login-sent">
            <MailCheck size={30} />
            <h1>Revisa tu correo</h1>
            <p>
              {sent === "sign-up"
                ? <>Enviamos un enlace a <strong>{email.trim()}</strong> para confirmar tu cuenta.</>
                : <>Si <strong>{email.trim()}</strong> tiene una cuenta, recibirá un enlace. Ábrelo en este mismo navegador.</>}
            </p>
            <p className="login-note">
              {sent === "sign-up"
                ? "Si ya tenías una cuenta con este correo, no recibirás nada: ingresa o recupera tu contraseña."
                : "Puede tardar unos minutos. Revisa también la carpeta de spam."}
            </p>
          </div>
          {errorBanner}
          {sent === "sign-up" ? (
            <button
              type="button"
              className="secondary-button wide"
              disabled={busy || resent}
              onClick={() => void run(() => onResend(email.trim())).then((ok) => ok && setResent(true))}
            >
              <Send size={17} /> {resent ? "Correo reenviado" : "Reenviar correo"}
            </button>
          ) : null}
          <button type="button" className="ghost-button wide" onClick={() => changeMode("sign-in")}>
            <ArrowLeft size={17} /> Volver a ingresar
          </button>
        </section>
      </div>
    );
  }

  const SubmitIcon = mode === "sign-in" ? LogIn : mode === "sign-up" ? UserPlus : Send;

  return (
    <div className="loading-screen login-screen">
      <form className="card login-card form-stack" onSubmit={(event) => void submit(event)}>
        <BrandLockup />
        {onSignUp && mode !== "recover" ? (
          <div className="login-tabs" role="group" aria-label="Ingresar o crear una cuenta">
            <button type="button" className={mode === "sign-in" ? "active" : ""} aria-pressed={mode === "sign-in"} onClick={() => changeMode("sign-in")}>
              Ingresar
            </button>
            <button type="button" className={mode === "sign-up" ? "active" : ""} aria-pressed={mode === "sign-up"} onClick={() => changeMode("sign-up")}>
              Crear cuenta
            </button>
          </div>
        ) : null}
        <div>
          <h1>{COPY[mode].title}</h1>
          <p>{INTRO[mode]}</p>
        </div>
        {onGoogle && mode !== "recover" ? (
          <GoogleButton
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError("");
              void onGoogle().then((message) => {
                if (!message) return;
                setError(message);
                setBusy(false);
              });
            }}
          />
        ) : null}
        {mode === "sign-up" ? (
          <div className="field">
            <label htmlFor="sign-up-name"><span>Tu nombre</span></label>
            <input
              id="sign-up-name"
              aria-describedby="sign-up-name-hint"
              autoComplete="name"
              required
              maxLength={200}
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
            />
            <small id="sign-up-name-hint" className="field-hint">Aparecerá en tus informes. Puedes cambiarlo después.</small>
          </div>
        ) : null}
        <label>
          <span>Correo</span>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        {mode !== "recover" ? (
          <PasswordField
            label="Contraseña"
            value={password}
            onChange={setPassword}
            autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
            hint={mode === "sign-up" ? `Al menos ${MIN_PASSWORD_LENGTH} caracteres.` : undefined}
          />
        ) : null}
        {errorBanner}
        <button className="primary-button wide" disabled={busy}>
          {busy ? <LoaderCircle className="spin" size={18} /> : <SubmitIcon size={18} />}
          {COPY[mode].submit}
        </button>
        {mode === "sign-in" ? (
          <button type="button" className="link-button" onClick={() => changeMode("recover")}>
            Olvidé mi contraseña
          </button>
        ) : null}
        {mode === "recover" ? (
          <button type="button" className="ghost-button wide" onClick={() => changeMode("sign-in")}>
            <ArrowLeft size={17} /> Volver a ingresar
          </button>
        ) : null}
        {mode === "sign-up" ? (
          <p className="login-note">No registres diagnósticos ni antecedentes personales de tus estudiantes.</p>
        ) : null}
      </form>
      {notice}
    </div>
  );
}
