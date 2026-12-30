import { Ocean } from './Ocean';
import { VisualTheme } from './VisualTheme';
import { Timer } from 'lucide-react';
import React, { useState } from 'react';
import { Mail, Lock, User, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useThemePreference } from '../lib/theme';
import { ThemeSelector } from './ThemeSelector';

interface AuthScreenProps {
  onGoogleSignIn: () => Promise<void>;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailRegister: (
    email: string,
    password: string,
    displayName: string,
  ) => Promise<void>;
  isSubmitting: boolean;
  errorNotice: string | null;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onGoogleSignIn,
  onEmailSignIn,
  onEmailRegister,
  isSubmitting,
  errorNotice,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [forgotHint, setForgotHint] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const { preference: themePreference, setPreference: setThemePreference } =
    useThemePreference();

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!email.trim() || !password) {
      setLocalError('Completá tu correo electrónico y contraseña.');
      return;
    }
    if (authMode === 'register' && password.length < 6) {
      setLocalError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    try {
      if (authMode === 'login') {
        await onEmailSignIn(email, password);
      } else {
        await onEmailRegister(
          email,
          password,
          displayName || email.split('@')[0],
        );
      }
    } catch {
      // Handled by parent errorNotice
    }
  };

  const activeError = localError || errorNotice;

  return (
    <div className="signin">
      <section>
        <div className="splashLogo">
          <h1>
            <span className="fruit" />P<Timer /><span className="editorial-o">o</span>
            mo<b>Task</b>
          </h1>
          <p>Modo Enfoque • Tu espacio para concentrarte y avanzar</p>
        </div>
        <img src="/team.png" alt="Equipo organizando un tablero de tareas" />
      </section>
      <section>
        <div>
          <div className="authBox">
            <div>
              <strong className="wordmark">
                <span className="fruit" />
                PomoTask
              </strong>
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-[#121814] dark:text-[#F1F4F1]">
                  {authMode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}
                </h1>
                <p className="text-sm text-[#364038] dark:text-[#B9C5BB] mt-1">
                  {authMode === 'login'
                    ? 'Bienvenido. Organizá tu tiempo y alcanzá tus metas.'
                    : 'Creá tu espacio personal y colaborá con tu equipo.'}
                </p>
              </div>
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-4">
              {authMode === 'register' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-semibold text-[#2F3730] dark:text-[#D5DDD6]"
                  >
                    Nombre completo
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#455047] dark:text-[#A8B5AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ej. Sofía Martínez"
                      maxLength={100}
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-[#FAF8F3]/60 dark:bg-[#212A24] border border-[#DDD8CA] dark:border-[#344139] rounded-xl text-[#121814] dark:text-[#F1F4F1] placeholder:text-[#576359] dark:placeholder:text-[#8D9C90] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-[#2F3730] dark:text-[#D5DDD6]"
                >
                  Correo electrónico
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#455047] dark:text-[#A8B5AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ejemplo@correo.com"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-[#FAF8F3]/60 dark:bg-[#212A24] border border-[#DDD8CA] dark:border-[#344139] rounded-xl text-[#121814] dark:text-[#F1F4F1] placeholder:text-[#576359] dark:placeholder:text-[#8D9C90] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-[#2F3730] dark:text-[#D5DDD6]"
                  >
                    Contraseña
                  </label>
                  {authMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => setForgotHint((v) => !v)}
                      className="text-xs font-medium text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF] transition-colors"
                    >
                      ¿Olvidaste tu contraseña?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#455047] dark:text-[#A8B5AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-[#FAF8F3]/60 dark:bg-[#212A24] border border-[#DDD8CA] dark:border-[#344139] rounded-xl text-[#121814] dark:text-[#F1F4F1] placeholder:text-[#576359] dark:placeholder:text-[#8D9C90] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                  />
                </div>
                {forgotHint && authMode === 'login' && (
                  <p className="text-xs text-[#364038] dark:text-[#B9C5BB] bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-lg px-3 py-2">
                    Podés acceder directamente con tu cuenta de Google o
                    solicitar un restablecimiento al administrador.
                  </p>
                )}
              </div>

              {authMode === 'login' && (
                <label className="inline-flex items-center gap-2 text-xs text-[#364038] dark:text-[#B9C5BB] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-[#CFCAC0] dark:border-[#3B4840] accent-[#567A60]"
                  />
                  Mantener sesión iniciada
                </label>
              )}

              {activeError && (
                <div className="flex items-start gap-2 p-3 bg-[#FCEEEB] dark:bg-[#321E1B] border border-[#F2CEC6] dark:border-[#5D332D] rounded-xl text-xs text-[#9E3E2B] dark:text-[#F4A696]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{activeError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#567A60] hover:bg-[#486851] rounded-xl transition-colors disabled:opacity-60 shadow-sm cursor-pointer"
              >
                {isSubmitting
                  ? 'Conectando...'
                  : authMode === 'login'
                    ? 'Iniciar sesión'
                    : 'Registrar cuenta'}
              </button>
            </form>

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-[#EAE6DA]" />
              <span className="mx-3 text-xs text-[#455047] dark:text-[#A8B5AA]">
                o continuar con
              </span>
              <div className="flex-grow border-t border-[#EAE6DA]" />
            </div>

            <div className="providers">
              <button
                type="button"
                onClick={onGoogleSignIn}
                disabled={isSubmitting}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-state" />
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {isSubmitting ? 'Conectando...' : 'Google'}
                  </span>
                </div>
              </button>
              <button
                type="button"
                onClick={() =>
                  setLocalError(
                    'Outlook aún no está configurado. Usá Google o correo electrónico.',
                  )
                }
              >
                <span>✉</span> Outlook
              </button>
            </div>

            <p className="text-center text-xs text-[#364038] dark:text-[#B9C5BB]">
              {authMode === 'login' ? (
                <>
                  ¿No tenés cuenta?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setLocalError(null);
                    }}
                    className="font-semibold text-[#567A60] dark:text-[#86BF96] hover:text-[#3A5842] underline-offset-2 hover:underline"
                  >
                    Registrate gratis
                  </button>
                </>
              ) : (
                <>
                  ¿Ya tenés una cuenta?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setLocalError(null);
                    }}
                    className="font-semibold text-[#567A60] dark:text-[#86BF96] hover:text-[#3A5842] underline-offset-2 hover:underline"
                  >
                    Iniciar sesión
                  </button>
                </>
              )}
            </p>
          </div>
        </div>

        <footer className="max-w-[430px] w-full mx-auto pt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-[#3E4840] dark:text-[#B4C0B6]">
          <VisualTheme />
          <span>PomoTask · ES</span>
          <ThemeSelector
            preference={themePreference}
            onChange={setThemePreference}
            compact
          />
        </footer>
      </section>
      <Ocean />
    </div>
  );
};
