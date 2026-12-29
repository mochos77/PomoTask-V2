import React, { useState } from 'react';

export interface AvatarBgPreset {
  id: string;
  label: string;
  from: string;
  to: string;
  ring: string;
}

export const AVATAR_BG_PRESETS: AvatarBgPreset[] = [
  { id: 'rose', label: 'Coral', from: '#F43F5E', to: '#BE123C', ring: 'ring-rose-200' },
  { id: 'indigo', label: 'Índigo', from: '#6366F1', to: '#3730A3', ring: 'ring-indigo-200' },
  { id: 'emerald', label: 'Esmeralda', from: '#10B981', to: '#047857', ring: 'ring-emerald-200' },
  { id: 'amber', label: 'Ámbar', from: '#F59E0B', to: '#B45309', ring: 'ring-amber-200' },
  { id: 'sky', label: 'Océano', from: '#0EA5E9', to: '#0369A1', ring: 'ring-sky-200' },
  { id: 'violet', label: 'Violeta', from: '#8B5CF6', to: '#5B21B6', ring: 'ring-violet-200' },
  { id: 'teal', label: 'Turquesa', from: '#14B8A6', to: '#0F766E', ring: 'ring-teal-200' },
  { id: 'orange', label: 'Terracota', from: '#F97316', to: '#C2410C', ring: 'ring-orange-200' },
  { id: 'pink', label: 'Fucsia', from: '#EC4899', to: '#9D174D', ring: 'ring-pink-200' },
  { id: 'slate', label: 'Grafito', from: '#334155', to: '#0F172A', ring: 'ring-slate-300' },
];

export const PORTRAIT_SKINS = [
  { id: 's1', label: 'Porcelana', hex: '#FDE2CC', shade: '#F2C6A5' },
  { id: 's2', label: 'Cálido claro', hex: '#F5CBA7', shade: '#E4B084' },
  { id: 's3', label: 'Trigueño', hex: '#D99B6C', shade: '#C18051' },
  { id: 's4', label: 'Canela', hex: '#A96B42', shade: '#8E542E' },
  { id: 's5', label: 'Ébano', hex: '#6B3E26', shade: '#522C18' },
];

export const PORTRAIT_HAIR_COLORS = [
  { id: 'h1', label: 'Negro', hex: '#1E293B' },
  { id: 'h2', label: 'Castaño', hex: '#5C3A21' },
  { id: 'h3', label: 'Rubio', hex: '#D4A359' },
  { id: 'h4', label: 'Cobrizo', hex: '#B44B28' },
  { id: 'h5', label: 'Platinado', hex: '#CBD5E1' },
  { id: 'h6', label: 'Azul noche', hex: '#312E81' },
];

export const PORTRAIT_HAIR_STYLES = [
  { id: 'short', label: 'Corto clásico' },
  { id: 'wavy', label: 'Ondulado' },
  { id: 'bun', label: 'Recogido' },
  { id: 'curly', label: 'Rizado' },
  { id: 'parted', label: 'Con raya' },
  { id: 'bald', label: 'Rapado' },
] as const;

export const PORTRAIT_OUTFIT_COLORS = [
  { id: 'o1', label: 'Blanco', hex: '#F8FAFC' },
  { id: 'o2', label: 'Carbón', hex: '#1E293B' },
  { id: 'o3', label: 'Coral', hex: '#E11D48' },
  { id: 'o4', label: 'Azul', hex: '#2563EB' },
  { id: 'o5', label: 'Bosque', hex: '#059669' },
  { id: 'o6', label: 'Mostaza', hex: '#D97706' },
];

export const PORTRAIT_ACCESSORIES = [
  { id: 'none', label: 'Sin lentes' },
  { id: 'round', label: 'Lentes redondos' },
  { id: 'square', label: 'Lentes cuadrados' },
  { id: 'shades', label: 'De sol' },
] as const;

export const PORTRAIT_EXPRESSIONS = [
  { id: 'smile', label: 'Sonrisa' },
  { id: 'happy', label: 'Alegre' },
  { id: 'calm', label: 'Sereno' },
] as const;

export interface PortraitAvatarConfig {
  bg: string;
  skin: string;
  hair: (typeof PORTRAIT_HAIR_STYLES)[number]['id'];
  hairColor: string;
  outfit: string;
  acc: (typeof PORTRAIT_ACCESSORIES)[number]['id'];
  expr: (typeof PORTRAIT_EXPRESSIONS)[number]['id'];
}

export const DEFAULT_PORTRAIT_CONFIG: PortraitAvatarConfig = {
  bg: 'indigo',
  skin: 's2',
  hair: 'short',
  hairColor: 'h1',
  outfit: 'o2',
  acc: 'none',
  expr: 'smile',
};

export function encodePortraitAvatar(cfg: PortraitAvatarConfig): string {
  return `avatar:portrait:bg=${cfg.bg}|skin=${cfg.skin}|hair=${cfg.hair}|hc=${cfg.hairColor}|out=${cfg.outfit}|acc=${cfg.acc}|expr=${cfg.expr}`;
}

export function parsePortraitAvatar(raw: string): PortraitAvatarConfig | null {
  if (!raw.startsWith('avatar:portrait:')) return null;
  const parts = raw.slice('avatar:portrait:'.length).split('|');
  const map: Record<string, string> = {};
  for (const p of parts) {
    const [k, v] = p.split('=');
    if (k && v) map[k] = v;
  }
  return {
    bg: map.bg || DEFAULT_PORTRAIT_CONFIG.bg,
    skin: map.skin || DEFAULT_PORTRAIT_CONFIG.skin,
    hair: (PORTRAIT_HAIR_STYLES.some((h) => h.id === map.hair)
      ? map.hair
      : DEFAULT_PORTRAIT_CONFIG.hair) as PortraitAvatarConfig['hair'],
    hairColor: map.hc || DEFAULT_PORTRAIT_CONFIG.hairColor,
    outfit: map.out || DEFAULT_PORTRAIT_CONFIG.outfit,
    acc: (PORTRAIT_ACCESSORIES.some((a) => a.id === map.acc)
      ? map.acc
      : DEFAULT_PORTRAIT_CONFIG.acc) as PortraitAvatarConfig['acc'],
    expr: (PORTRAIT_EXPRESSIONS.some((e) => e.id === map.expr)
      ? map.expr
      : DEFAULT_PORTRAIT_CONFIG.expr) as PortraitAvatarConfig['expr'],
  };
}

export function encodeMonogramAvatar(bgId: string, pattern: 'clean' | 'rings' | 'grid' = 'rings'): string {
  return `avatar:mono:bg=${bgId}|pat=${pattern}`;
}

export function parseMonogramAvatar(raw: string): { bg: string; pat: 'clean' | 'rings' | 'grid' } | null {
  if (!raw.startsWith('avatar:mono:')) return null;
  const parts = raw.slice('avatar:mono:'.length).split('|');
  const map: Record<string, string> = {};
  for (const p of parts) {
    const [k, v] = p.split('=');
    if (k && v) map[k] = v;
  }
  return {
    bg: map.bg || 'indigo',
    pat: map.pat === 'clean' || map.pat === 'grid' ? map.pat : 'rings',
  };
}

export function getInitials(name: string): string {
  const clean = (name || 'U').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function hashStringToIndex(str: string, mod: number): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h) % mod;
}

const PortraitSvg: React.FC<{ config: PortraitAvatarConfig }> = ({ config }) => {
  const bg = AVATAR_BG_PRESETS.find((b) => b.id === config.bg) || AVATAR_BG_PRESETS[1];
  const skin = PORTRAIT_SKINS.find((s) => s.id === config.skin) || PORTRAIT_SKINS[1];
  const hairCol = PORTRAIT_HAIR_COLORS.find((h) => h.id === config.hairColor) || PORTRAIT_HAIR_COLORS[0];
  const outfit = PORTRAIT_OUTFIT_COLORS.find((o) => o.id === config.outfit) || PORTRAIT_OUTFIT_COLORS[1];
  const gradId = `avbg_${config.bg}_${config.skin}_${config.hair}`;

  return (
    <svg viewBox="0 0 100 100" className="w-full h-full block" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={bg.from} />
          <stop offset="100%" stopColor={bg.to} />
        </linearGradient>
      </defs>

      {/* Background */}
      <rect width="100" height="100" fill={`url(#${gradId})`} />
      <circle cx="82" cy="18" r="22" fill="#FFFFFF" fillOpacity="0.12" />
      <circle cx="14" cy="86" r="18" fill="#000000" fillOpacity="0.08" />

      {/* Back hair layer for longer styles */}
      {config.hair === 'wavy' && (
        <path
          d="M24 44 C20 62, 22 76, 30 82 L70 82 C78 76, 80 62, 76 44 C75 26, 65 18, 50 18 C35 18, 25 26, 24 44 Z"
          fill={hairCol.hex}
        />
      )}
      {config.hair === 'bun' && (
        <g fill={hairCol.hex}>
          <circle cx="50" cy="17" r="11" />
          <path d="M27 42 C27 25, 36 20, 50 20 C64 20, 73 25, 73 42 Z" />
        </g>
      )}
      {config.hair === 'curly' && (
        <g fill={hairCol.hex}>
          <circle cx="32" cy="30" r="11" />
          <circle cx="44" cy="24" r="12" />
          <circle cx="58" cy="24" r="12" />
          <circle cx="69" cy="31" r="11" />
          <circle cx="27" cy="43" r="9" />
          <circle cx="73" cy="43" r="9" />
        </g>
      )}

      {/* Shoulders & Outfit */}
      <path
        d="M16 102 C18 82, 32 74, 50 74 C68 74, 82 82, 84 102 Z"
        fill={outfit.hex}
      />
      <path
        d="M39 75 L50 86 L61 75"
        fill="none"
        stroke="#0F172A"
        strokeOpacity="0.16"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Neck */}
      <rect x="43" y="62" width="14" height="16" rx="6" fill={skin.shade} />

      {/* Ears */}
      <circle cx="29" cy="50" r="5" fill={skin.shade} />
      <circle cx="71" cy="50" r="5" fill={skin.shade} />

      {/* Face */}
      <rect x="31" y="27" width="38" height="43" rx="19" fill={skin.hex} />

      {/* Blush */}
      <ellipse cx="38" cy="54" rx="4" ry="2.2" fill="#F43F5E" fillOpacity="0.18" />
      <ellipse cx="62" cy="54" rx="4" ry="2.2" fill="#F43F5E" fillOpacity="0.18" />

      {/* Front Hair */}
      {config.hair === 'short' && (
        <path
          d="M29 44 C29 27, 38 20, 50 20 C62 20, 71 27, 71 44 C68 35, 60 31, 50 32 C40 31, 32 35, 29 44 Z"
          fill={hairCol.hex}
        />
      )}
      {config.hair === 'parted' && (
        <path
          d="M29 45 C28 27, 38 19, 52 19 C64 19, 72 28, 71 44 C66 34, 56 30, 44 33 C37 35, 32 39, 29 45 Z"
          fill={hairCol.hex}
        />
      )}
      {config.hair === 'wavy' && (
        <path
          d="M29 43 C31 28, 40 22, 50 22 C60 22, 69 28, 71 43 C65 34, 57 31, 50 31 C43 31, 35 34, 29 43 Z"
          fill={hairCol.hex}
        />
      )}
      {config.hair === 'bun' && (
        <path
          d="M30 42 C32 28, 40 23, 50 23 C60 23, 68 28, 70 42 C64 33, 57 31, 50 31 C43 31, 36 33, 30 42 Z"
          fill={hairCol.hex}
        />
      )}
      {config.hair === 'curly' && (
        <g fill={hairCol.hex}>
          <circle cx="37" cy="31" r="7" />
          <circle cx="48" cy="28" r="7.5" />
          <circle cx="60" cy="30" r="7" />
        </g>
      )}

      {/* Eyebrows */}
      <path d="M37 42 Q41 40 45 42" stroke="#1E293B" strokeOpacity="0.65" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M55 42 Q59 40 63 42" stroke="#1E293B" strokeOpacity="0.65" strokeWidth="2" strokeLinecap="round" fill="none" />

      {/* Eyes */}
      {config.acc !== 'shades' && (
        <g fill="#0F172A">
          <circle cx="41" cy="48" r="2.6" />
          <circle cx="59" cy="48" r="2.6" />
          <circle cx="42" cy="47.2" r="0.8" fill="#FFFFFF" />
          <circle cx="60" cy="47.2" r="0.8" fill="#FFFFFF" />
        </g>
      )}

      {/* Accessories (Glasses) */}
      {config.acc === 'round' && (
        <g stroke="#0F172A" strokeWidth="2" fill="#FFFFFF" fillOpacity="0.18">
          <circle cx="41" cy="48" r="6.5" />
          <circle cx="59" cy="48" r="6.5" />
          <line x1="47.5" y1="48" x2="52.5" y2="48" />
        </g>
      )}
      {config.acc === 'square' && (
        <g stroke="#0F172A" strokeWidth="2" fill="#FFFFFF" fillOpacity="0.18">
          <rect x="34" y="42.5" width="13.5" height="10.5" rx="2.5" />
          <rect x="52.5" y="42.5" width="13.5" height="10.5" rx="2.5" />
          <line x1="47.5" y1="47.5" x2="52.5" y2="47.5" />
        </g>
      )}
      {config.acc === 'shades' && (
        <g stroke="#0F172A" strokeWidth="1.8" fill="#0F172A" fillOpacity="0.88">
          <rect x="33.5" y="43" width="14" height="10" rx="3" />
          <rect x="52.5" y="43" width="14" height="10" rx="3" />
          <line x1="47.5" y1="47" x2="52.5" y2="47" />
        </g>
      )}

      {/* Mouth / Expression */}
      {config.expr === 'smile' && (
        <path
          d="M43 58 Q50 64 57 58"
          stroke="#7C2D12"
          strokeWidth="2.3"
          strokeLinecap="round"
          fill="none"
        />
      )}
      {config.expr === 'happy' && (
        <path
          d="M42 57 Q50 66 58 57 Z"
          fill="#FFFFFF"
          stroke="#7C2D12"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
      {config.expr === 'calm' && (
        <path
          d="M44 59 Q50 61 56 59"
          stroke="#7C2D12"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
      )}
    </svg>
  );
};

interface UserAvatarProps {
  uid?: string;
  name: string;
  photoUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showRing?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-5 h-5 text-[9px]',
  sm: 'w-6 h-6 text-[11px]',
  md: 'w-8 h-8 text-xs',
  lg: 'w-11 h-11 text-sm',
  xl: 'w-20 h-20 text-2xl',
};

export const UserAvatar: React.FC<UserAvatarProps> = ({
  uid,
  name,
  photoUrl,
  size = 'sm',
  showRing = true,
  className = '',
}) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const raw = (photoUrl || '').trim();
  const imgFailed = Boolean(raw && failedUrl === raw);
  const sizeClass = SIZE_CLASSES[size];

  const portraitCfg = parsePortraitAvatar(raw);
  if (portraitCfg) {
    const bg = AVATAR_BG_PRESETS.find((b) => b.id === portraitCfg.bg) || AVATAR_BG_PRESETS[1];
    return (
      <span
        title={name}
        className={`inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 select-none ${sizeClass} ${
          showRing ? `ring-2 ring-white dark:ring-[#1C241F] shadow-sm ${bg.ring}` : ''
        } ${className}`}
      >
        <PortraitSvg config={portraitCfg} />
      </span>
    );
  }

  const monoCfg = parseMonogramAvatar(raw);
  if (monoCfg) {
    const bg = AVATAR_BG_PRESETS.find((b) => b.id === monoCfg.bg) || AVATAR_BG_PRESETS[1];
    return (
      <span
        title={name}
        style={{ backgroundImage: `linear-gradient(135deg, ${bg.from}, ${bg.to})` }}
        className={`relative inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 font-display font-bold text-white select-none ${sizeClass} ${
          showRing ? 'ring-2 ring-white dark:ring-[#1C241F] shadow-sm' : ''
        } ${className}`}
      >
        {monoCfg.pat === 'rings' && (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full border border-white/25 scale-75 pointer-events-none"
          />
        )}
        {monoCfg.pat === 'grid' && (
          <span
            aria-hidden="true"
            className="absolute -right-1/4 -top-1/4 w-3/4 h-3/4 rounded-full bg-white/15 pointer-events-none"
          />
        )}
        <span className="relative z-10 tracking-tight leading-none">{getInitials(name)}</span>
      </span>
    );
  }

  if (raw && !imgFailed && (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:image/'))) {
    return (
      <span
        title={name}
        className={`inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 bg-[#EFECE4] dark:bg-[#232D27] select-none ${sizeClass} ${
          showRing ? 'ring-2 ring-white dark:ring-[#1C241F] shadow-sm' : ''
        } ${className}`}
      >
        <img
          src={raw}
          alt={name}
          onError={() => setFailedUrl(raw)}
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
        />
      </span>
    );
  }

  // Deterministic editorial gradient fallback by user id/name
  const preset = AVATAR_BG_PRESETS[hashStringToIndex(uid || name || 'Pomotask', AVATAR_BG_PRESETS.length)];
  return (
    <span
      title={name}
      style={{ backgroundImage: `linear-gradient(135deg, ${preset.from}, ${preset.to})` }}
      className={`inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 font-display font-bold text-white select-none ${sizeClass} ${
        showRing ? 'ring-2 ring-white dark:ring-[#1C241F] shadow-sm' : ''
      } ${className}`}
    >
      <span className="tracking-tight leading-none">{getInitials(name)}</span>
    </span>
  );
};
