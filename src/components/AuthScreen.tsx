import React, { useState } from 'react';
import { Mail, Lock, User, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useThemePreference } from '../lib/theme';
import { ThemeSelector } from './ThemeSelector';

interface AuthScreenProps {
  onGoogleSignIn: () => Promise<void>;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailRegister: (email: string, password: string, displayName: string) => Promise<void>;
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
  const { preference: themePreference, setPreference: setThemePreference } = useThemePreference();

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
        await onEmailRegister(email, password, displayName || email.split('@')[0]);
      }
    } catch {
      // Handled by parent errorNotice
    }
  };

  const activeError = localError || errorNotice;

  return (
    <div className="min-h-screen bg-[#FAF8F3] dark:bg-[#111613] grid grid-cols-1 lg:grid-cols-2">
      {/* Left Botanical Brand & Vector Workspace Panel */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#DCE8DF] via-[#E6EFE8] to-[#D4E2D8] dark:from-[#16211A] dark:via-[#1A281F] dark:to-[#131D17] border-b lg:border-b-0 lg:border-r border-[#D6E0D8] dark:border-[#28352C] px-8 py-10 lg:px-14 lg:py-14 flex flex-col justify-between">
        {/* Soft ambient radial accents */}
        <div
          className="pointer-events-none absolute -top-24 -left-24 w-72 h-72 rounded-full bg-[#C4D9C9]/45 dark:bg-[#2F4E3A]/35 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -right-16 w-80 h-80 rounded-full bg-[#FAF8F3]/60 dark:bg-[#1D2D23]/40 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 max-w-lg mx-auto w-full text-center lg:text-left pt-2">
          <div className="inline-flex flex-col sm:flex-row items-center gap-4 lg:justify-start">
            <img
              src="/assets/aistudio/PomoTask_Logo_19a2bca3.png"
              alt="Logo de PomoTask"
              className="w-28 h-28 sm:w-32 sm:h-32 lg:w-36 lg:h-36 object-contain shrink-0 drop-shadow-[0_12px_26px_rgba(31,39,33,0.14)]"
            />
            <div>
              <span className="font-display text-4xl lg:text-5xl font-bold tracking-tight block">
                <span className="text-[#D45B43] dark:text-[#F0856E]">Pomo</span>
                <span className="text-[#3A6447] dark:text-[#8EC59E]">Task</span>
              </span>
              <p className="mt-2 text-base font-medium text-[#2F4335] dark:text-[#C8D8CC]">
                Modo Enfoque · Tu espacio para concentrarte y avanzar
              </p>
            </div>
          </div>
        </div>

        {/* Crisp Vector Collaboration, Kanban, Calendar & Timer Illustration */}
        <div className="relative z-10 max-w-xl mx-auto w-full my-8 lg:my-6">
          <svg
            viewBox="0 0 540 360"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-auto drop-shadow-[0_14px_34px_rgba(38,59,45,0.08)]"
            aria-hidden="true"
          >
            {/* Soft organic background blob */}
            <ellipse cx="278" cy="195" rx="220" ry="138" fill="#F2F6F2" opacity="0.72" />

            {/* Floating rating badge */}
            <g transform="translate(18, 128)">
              <rect width="84" height="30" rx="8" fill="#6F8C77" />
              <circle cx="20" cy="15" r="4" fill="#F4C76C" />
              <circle cx="36" cy="15" r="4" fill="#F4C76C" />
              <circle cx="52" cy="15" r="4" fill="#F4C76C" />
              <circle cx="68" cy="15" r="4" fill="#F4C76C" opacity="0.45" />
            </g>

            {/* Main App Board Card */}
            <rect x="88" y="64" width="320" height="222" rx="14" fill="#FFFFFF" stroke="#D8DFD8" strokeWidth="2" />
            {/* Board Top Bar */}
            <path d="M88 78C88 70.268 94.268 64 102 64H394C401.732 64 408 70.268 408 78V86H88V78Z" fill="#D95338" />
            <circle cx="104" cy="75" r="3.2" fill="#FFFFFF" opacity="0.85" />
            <circle cx="116" cy="75" r="3.2" fill="#FFFFFF" opacity="0.85" />
            <circle cx="128" cy="75" r="3.2" fill="#FFFFFF" opacity="0.85" />

            {/* Column 1 */}
            <rect x="104" y="98" width="88" height="172" rx="8" fill="#FAF8F3" />
            <rect x="112" y="106" width="12" height="12" rx="3" fill="#D95338" />
            <rect x="129" y="109" width="44" height="6" rx="3" fill="#D6D3C8" />
            <rect x="112" y="128" width="72" height="46" rx="6" fill="#FFFFFF" stroke="#E4E0D5" />
            <rect x="118" y="135" width="12" height="12" rx="3" fill="#567A60" />
            <path d="M121 141L123.5 143.5L127.5 138.5" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="118" y="153" width="52" height="5" rx="2.5" fill="#7D857C" />
            <rect x="118" y="162" width="38" height="4" rx="2" fill="#C4C9C1" />
            <rect x="112" y="182" width="72" height="42" rx="6" fill="#FFFFFF" stroke="#E4E0D5" />
            <rect x="118" y="190" width="12" height="12" rx="3" fill="#E3976C" />
            <rect x="135" y="193" width="38" height="5" rx="2.5" fill="#B6BBB2" />
            <rect x="118" y="208" width="56" height="4" rx="2" fill="#D6D3C8" />

            {/* Column 2 */}
            <rect x="204" y="98" width="88" height="172" rx="8" fill="#FAF8F3" />
            <rect x="212" y="106" width="12" height="12" rx="3" fill="#738A96" />
            <rect x="229" y="109" width="42" height="6" rx="3" fill="#D6D3C8" />
            <rect x="212" y="128" width="72" height="52" rx="6" fill="#FFFFFF" stroke="#E4E0D5" />
            <rect x="218" y="136" width="14" height="12" rx="3" fill="#D95338" />
            <rect x="218" y="155" width="46" height="6" rx="3" fill="#567A60" />
            <rect x="218" y="166" width="58" height="5" rx="2.5" fill="#E4E0D5" />
            <rect x="218" y="166" width="36" height="5" rx="2.5" fill="#6F8F77" />
            <rect x="212" y="188" width="72" height="42" rx="6" fill="#FFFFFF" stroke="#E4E0D5" />
            <rect x="218" y="196" width="12" height="12" rx="3" fill="#C4C9C1" />
            <rect x="235" y="199" width="38" height="5" rx="2.5" fill="#D6D3C8" />

            {/* Column 3 */}
            <rect x="304" y="98" width="88" height="172" rx="8" fill="#FAF8F3" />
            <rect x="312" y="106" width="12" height="12" rx="3" fill="#567A60" />
            <rect x="329" y="109" width="44" height="6" rx="3" fill="#D6D3C8" />
            <rect x="312" y="128" width="72" height="42" rx="6" fill="#E8F1EB" stroke="#C7DEC9" />
            <rect x="318" y="136" width="12" height="12" rx="3" fill="#567A60" />
            <path d="M321 142L323.5 144.5L327.5 139.5" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="335" y="139" width="40" height="5" rx="2.5" fill="#567A60" />
            <rect x="312" y="178" width="72" height="42" rx="6" fill="#E8F1EB" stroke="#C7DEC9" />
            <rect x="318" y="186" width="12" height="12" rx="3" fill="#567A60" />
            <path d="M321 192L323.5 194.5L327.5 189.5" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="335" y="189" width="36" height="5" rx="2.5" fill="#567A60" />

            {/* Floating Stopwatch Timer */}
            <g transform="translate(422, 72)">
              <rect x="24" y="0" width="10" height="8" rx="2" fill="#D95338" />
              <circle cx="29" cy="34" r="27" fill="#FFFFFF" stroke="#D95338" strokeWidth="5" />
              <path d="M29 34V18M29 34L40 40" stroke="#D95338" strokeWidth="2.8" strokeLinecap="round" />
              <circle cx="29" cy="34" r="3" fill="#3A6447" />
            </g>

            {/* Floating Mini Calendar */}
            <g transform="translate(432, 162)">
              <rect width="74" height="62" rx="8" fill="#FFFFFF" stroke="#D8DFD8" strokeWidth="1.5" />
              <path d="M0 8C0 3.58172 3.58172 0 8 0H66C70.4183 0 74 3.58172 74 8V16H0V8Z" fill="#567A60" />
              <rect x="10" y="24" width="10" height="8" rx="2" fill="#E4E0D5" />
              <rect x="24" y="24" width="10" height="8" rx="2" fill="#E4E0D5" />
              <rect x="38" y="24" width="10" height="8" rx="2" fill="#D95338" />
              <rect x="52" y="24" width="10" height="8" rx="2" fill="#E4E0D5" />
              <rect x="10" y="36" width="10" height="8" rx="2" fill="#E4E0D5" />
              <rect x="24" y="36" width="10" height="8" rx="2" fill="#6F8F77" />
              <rect x="38" y="36" width="10" height="8" rx="2" fill="#E4E0D5" />
              <rect x="52" y="36" width="10" height="8" rx="2" fill="#E4E0D5" />
            </g>

            {/* Botanical Plants */}
            <g transform="translate(22, 232)">
              <path d="M12 72H44L39 98H17L12 72Z" fill="#D6C6B2" />
              <path d="M28 72C26 52 14 40 6 32C18 34 26 44 28 58C30 42 40 30 50 26C42 42 34 52 28 72Z" fill="#567A60" />
              <path d="M28 72C28 50 28 32 28 18C34 32 34 50 28 72Z" fill="#70947A" />
            </g>

            {/* Stylized Collaborators */}
            {/* Person Left */}
            <g transform="translate(72, 212)">
              <rect x="18" y="64" width="9" height="46" rx="4" fill="#233745" />
              <rect x="31" y="64" width="9" height="46" rx="4" fill="#233745" />
              <path d="M14 26C14 19 20 15 28 15C36 15 42 20 42 28V66H14V26Z" fill="#467C62" />
              <circle cx="28" cy="8" r="8" fill="#E8B899" />
              <path d="M20 7C20 2 24 -1 29 0C33 1 36 4 36 8C32 6 24 6 20 7Z" fill="#233745" />
              <path d="M38 28L56 14" stroke="#E8B899" strokeWidth="6" strokeLinecap="round" />
            </g>

            {/* Person Center Desk */}
            <g transform="translate(332, 218)">
              <rect x="12" y="48" width="96" height="6" rx="3" fill="#C9A882" />
              <rect x="20" y="54" width="5" height="48" fill="#B5926B" />
              <rect x="94" y="54" width="5" height="48" fill="#B5926B" />
              <path d="M36 48L44 26H68L60 48H36Z" fill="#C8CED0" />
              <path d="M74 28C74 20 80 15 88 15C96 15 102 21 102 29V50H74V28Z" fill="#DF7D63" />
              <circle cx="88" cy="7" r="8" fill="#E8B899" />
              <path d="M80 6C80 1 85 -2 90 -1C95 0 98 4 98 12C94 8 84 6 80 6Z" fill="#233745" />
              <rect x="70" y="50" width="32" height="52" rx="4" fill="#325061" />
            </g>

            {/* Ground line */}
            <line x1="20" y1="330" x2="516" y2="330" stroke="#9EB0A3" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>

        <div className="relative z-10 max-w-lg mx-auto w-full hidden lg:flex items-center gap-6 text-xs font-medium text-[#3C5243] dark:text-[#B4C8B9]">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#567A60] dark:text-[#8EC59E]" />
            Matriz &amp; Kanban
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#567A60] dark:text-[#8EC59E]" />
            Pomodoro Deep Work
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#567A60] dark:text-[#8EC59E]" />
            Google Workspace
          </span>
        </div>
      </section>

      {/* Right Cream Canvas & Elevated Auth Card */}
      <section className="flex flex-col justify-between px-6 py-10 sm:px-12 lg:px-16">
        <div className="flex-1 flex items-center justify-center">
          <div className="w-full max-w-[430px] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-8 sm:p-9 shadow-[0_10px_32px_rgba(31,39,33,0.06)] space-y-6">
            <div className="flex flex-col items-center text-center space-y-2.5">
              <img
                src="/assets/aistudio/PomoTask_Logo_19a2bca3.png"
                alt="Logo de PomoTask"
                className="w-24 h-24 sm:w-28 sm:h-28 object-contain drop-shadow-[0_8px_18px_rgba(31,39,33,0.12)]"
              />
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
                  <label htmlFor="auth-name" className="block text-xs font-semibold text-[#2F3730] dark:text-[#D5DDD6]">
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
                <label htmlFor="auth-email" className="block text-xs font-semibold text-[#2F3730] dark:text-[#D5DDD6]">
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
                  <label htmlFor="auth-password" className="block text-xs font-semibold text-[#2F3730] dark:text-[#D5DDD6]">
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
                    Podés acceder directamente con tu cuenta de Google o solicitar un restablecimiento al administrador.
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
              <span className="mx-3 text-xs text-[#455047] dark:text-[#A8B5AA]">o continuar con</span>
              <div className="flex-grow border-t border-[#EAE6DA]" />
            </div>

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
                  {isSubmitting ? 'Conectando...' : 'Continuar con Google'}
                </span>
              </div>
            </button>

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
          <span>Calendar · Gmail · Drive sincronizados</span>
          <ThemeSelector preference={themePreference} onChange={setThemePreference} compact />
        </footer>
      </section>
    </div>
  );
};
