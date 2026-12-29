import React, { useEffect, useRef, useState } from 'react';
import { X, Upload, Sparkles, Shuffle, Check, Camera, Type } from 'lucide-react';
import {
  AVATAR_BG_PRESETS,
  DEFAULT_PORTRAIT_CONFIG,
  PORTRAIT_ACCESSORIES,
  PORTRAIT_EXPRESSIONS,
  PORTRAIT_HAIR_COLORS,
  PORTRAIT_HAIR_STYLES,
  PORTRAIT_OUTFIT_COLORS,
  PORTRAIT_SKINS,
  UserAvatar,
  encodeMonogramAvatar,
  encodePortraitAvatar,
  parseMonogramAvatar,
  parsePortraitAvatar,
  type PortraitAvatarConfig,
} from './UserAvatar';

interface ProfileAvatarModalProps {
  open: boolean;
  displayName: string;
  photoUrl: string;
  googlePhotoUrl?: string | null;
  onClose: () => void;
  onSave: (payload: { displayName: string; photoUrl: string }) => Promise<void>;
}

async function compressImageFileToAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('El archivo seleccionado no es una imagen válida.'));
      img.onload = () => {
        const size = 144;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen en este navegador.'));
          return;
        }
        // Center-crop square
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        let quality = 0.8;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 30000 && quality > 0.35) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > 34000) {
          reject(new Error('La imagen es demasiado compleja. Probá con otra foto más liviana.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const ProfileAvatarModal: React.FC<ProfileAvatarModalProps> = ({
  open,
  displayName,
  photoUrl,
  googlePhotoUrl,
  onClose,
  onSave,
}) => {
  const [nameDraft, setNameDraft] = useState(displayName);
  const [mode, setMode] = useState<'portrait' | 'photo' | 'monogram'>('portrait');
  const [portraitCfg, setPortraitCfg] = useState<PortraitAvatarConfig>(DEFAULT_PORTRAIT_CONFIG);
  const [monoBg, setMonoBg] = useState<string>('rose');
  const [monoPat, setMonoPat] = useState<'clean' | 'rings' | 'grid'>('rings');
  const [uploadedPhoto, setUploadedPhoto] = useState<string>('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setNameDraft(displayName);
    setPhotoError(null);

    const parsedPortrait = parsePortraitAvatar(photoUrl);
    const parsedMono = parseMonogramAvatar(photoUrl);
    if (parsedPortrait) {
      setMode('portrait');
      setPortraitCfg(parsedPortrait);
      setUploadedPhoto(googlePhotoUrl || '');
    } else if (parsedMono) {
      setMode('monogram');
      setMonoBg(parsedMono.bg);
      setMonoPat(parsedMono.pat);
      setUploadedPhoto(googlePhotoUrl || '');
    } else if (photoUrl) {
      setMode('photo');
      setUploadedPhoto(photoUrl);
    } else {
      setMode('portrait');
      setPortraitCfg(DEFAULT_PORTRAIT_CONFIG);
      setUploadedPhoto(googlePhotoUrl || '');
    }
  }, [open, displayName, photoUrl, googlePhotoUrl]);

  if (!open) return null;

  const previewPhotoUrl =
    mode === 'portrait'
      ? encodePortraitAvatar(portraitCfg)
      : mode === 'monogram'
        ? encodeMonogramAvatar(monoBg, monoPat)
        : uploadedPhoto;

  const handleRandomizePortrait = () => {
    const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
    setPortraitCfg({
      bg: pick(AVATAR_BG_PRESETS).id,
      skin: pick(PORTRAIT_SKINS).id,
      hair: pick(PORTRAIT_HAIR_STYLES).id,
      hairColor: pick(PORTRAIT_HAIR_COLORS).id,
      outfit: pick(PORTRAIT_OUTFIT_COLORS).id,
      acc: pick(PORTRAIT_ACCESSORIES).id,
      expr: pick(PORTRAIT_EXPRESSIONS).id,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Seleccioná un archivo de imagen (JPG, PNG o WebP).');
      e.target.value = '';
      return;
    }
    try {
      const compressed = await compressImageFileToAvatarDataUrl(file);
      setUploadedPhoto(compressed);
      setMode('photo');
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'No se pudo procesar la foto.');
    }
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameDraft.trim()) return;
    setSaving(true);
    try {
      await onSave({
        displayName: nameDraft.trim(),
        photoUrl: previewPhotoUrl,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2721]/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-between shrink-0">
          <div>
            <h3 className="font-display text-base font-bold text-[#121814] dark:text-[#F1F4F1]">
              Perfil y Estudio de Avatar
            </h3>
            <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
              Tu avatar aparece en todas tus tareas, subtareas y mensajes para identificarte al instante.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#455047] dark:text-[#A8B5AA] hover:text-[#121814] dark:hover:text-[#FFFFFF] rounded-lg"
            aria-label="Cerrar editor de perfil"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Top Preview + Name */}
          <div className="flex flex-col sm:flex-row items-center gap-5 p-4 bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl">
            <UserAvatar
              name={nameDraft || displayName}
              photoUrl={previewPhotoUrl}
              size="xl"
              className="shadow-md"
            />
            <div className="flex-1 w-full space-y-2.5">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6]">
                  Nombre visible en el equipo
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm font-medium bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:border-[#567A60]"
                />
              </div>
              <div className="flex items-center gap-2 text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                <span>Vista previa en tarea:</span>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-full text-[#344037] dark:text-[#C5D1C7] font-medium">
                  <UserAvatar name={nameDraft || displayName} photoUrl={previewPhotoUrl} size="xs" showRing={false} />
                  {nameDraft.trim() || displayName}
                </span>
              </div>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-2 p-1 bg-[#EFECE4] dark:bg-[#232D27] rounded-xl">
            <button
              type="button"
              onClick={() => setMode('portrait')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'portrait'
                  ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm'
                  : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
              Crear avatar
            </button>
            <button
              type="button"
              onClick={() => setMode('photo')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'photo'
                  ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm'
                  : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <Camera className="w-3.5 h-3.5 text-[#5F7B88] dark:text-[#A5C3D2]" />
              Subir foto
            </button>
            <button
              type="button"
              onClick={() => setMode('monogram')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'monogram'
                  ? 'bg-white dark:bg-[#1C241F] text-[#121814] dark:text-[#F1F4F1] shadow-sm'
                  : 'text-[#364038] dark:text-[#B9C5BB] hover:text-[#121814] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <Type className="w-3.5 h-3.5 text-[#B37E34]" />
              Iniciales
            </button>
          </div>

          {/* ==================== MODE 1: ILLUSTRATED AVATAR CREATOR ==================== */}
          {mode === 'portrait' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#121814] dark:text-[#F1F4F1]">Personalizá tu avatar ilustrado</p>
                <button
                  type="button"
                  onClick={handleRandomizePortrait}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#344037] dark:text-[#C5D1C7] bg-[#EFECE4] dark:bg-[#232D27] hover:bg-[#E4E0D5] rounded-lg transition-colors"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  Sorprenderme
                </button>
              </div>

              {/* Background Color */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#364038] dark:text-[#B9C5BB]">Color de fondo</label>
                <div className="flex flex-wrap gap-2">
                  {AVATAR_BG_PRESETS.map((bg) => (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => setPortraitCfg((prev) => ({ ...prev, bg: bg.id }))}
                      title={bg.label}
                      style={{ backgroundImage: `linear-gradient(135deg, ${bg.from}, ${bg.to})` }}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform ${
                        portraitCfg.bg === bg.id
                          ? 'ring-2 ring-offset-2 ring-[#567A60] scale-110'
                          : 'hover:scale-105'
                      }`}
                    >
                      {portraitCfg.bg === bg.id && <Check className="w-3.5 h-3.5 text-white" />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Skin Tone */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#364038] dark:text-[#B9C5BB]">Tono de piel</label>
                  <div className="flex items-center gap-2">
                    {PORTRAIT_SKINS.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setPortraitCfg((prev) => ({ ...prev, skin: s.id }))}
                        title={s.label}
                        style={{ backgroundColor: s.hex }}
                        className={`w-7 h-7 rounded-full border border-[#D4CFC2] dark:border-[#344139] flex items-center justify-center ${
                          portraitCfg.skin === s.id ? 'ring-2 ring-offset-2 ring-[#567A60]' : ''
                        }`}
                      >
                        {portraitCfg.skin === s.id && <Check className="w-3 h-3 text-[#121814] dark:text-[#F1F4F1]" />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Hair Color */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#364038] dark:text-[#B9C5BB]">Color de cabello</label>
                  <div className="flex items-center gap-2">
                    {PORTRAIT_HAIR_COLORS.map((hc) => (
                      <button
                        key={hc.id}
                        type="button"
                        onClick={() => setPortraitCfg((prev) => ({ ...prev, hairColor: hc.id }))}
                        title={hc.label}
                        style={{ backgroundColor: hc.hex }}
                        className={`w-7 h-7 rounded-full border border-[#D4CFC2] dark:border-[#344139] flex items-center justify-center ${
                          portraitCfg.hairColor === hc.id ? 'ring-2 ring-offset-2 ring-[#567A60]' : ''
                        }`}
                      >
                        {portraitCfg.hairColor === hc.id && (
                          <Check className={`w-3 h-3 ${hc.id === 'h5' ? 'text-[#121814] dark:text-[#F1F4F1]' : 'text-white'}`} />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Hair Style */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#364038] dark:text-[#B9C5BB]">Peinado</label>
                  <div className="flex flex-wrap gap-1.5">
                    {PORTRAIT_HAIR_STYLES.map((hs) => (
                      <button
                        key={hs.id}
                        type="button"
                        onClick={() => setPortraitCfg((prev) => ({ ...prev, hair: hs.id }))}
                        className={`px-2.5 py-1 text-xs rounded-lg border transition-colors ${
                          portraitCfg.hair === hs.id
                            ? 'bg-[#567A60] text-white border-[#567A60]'
                            : 'bg-white dark:bg-[#1C241F] text-[#4D574F] dark:text-[#B4C0B6] border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]'
                        }`}
                      >
                        {hs.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Accessories */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#364038] dark:text-[#B9C5BB]">Anteojos</label>
                  <div className="flex flex-wrap gap-1.5">
                    {PORTRAIT_ACCESSORIES.map((ac) => (
                      <button
                        key={ac.id}
                        type="button"
                        onClick={() => setPortraitCfg((prev) => ({ ...prev, acc: ac.id }))}
                        className={`px-2.5 py-1 text-xs rounded-lg border transition-colors ${
                          portraitCfg.acc === ac.id
                            ? 'bg-[#567A60] text-white border-[#567A60]'
                            : 'bg-white dark:bg-[#1C241F] text-[#4D574F] dark:text-[#B4C0B6] border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]'
                        }`}
                      >
                        {ac.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Expression */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#364038] dark:text-[#B9C5BB]">Expresión</label>
                  <div className="flex flex-wrap gap-1.5">
                    {PORTRAIT_EXPRESSIONS.map((ex) => (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => setPortraitCfg((prev) => ({ ...prev, expr: ex.id }))}
                        className={`px-2.5 py-1 text-xs rounded-lg border transition-colors ${
                          portraitCfg.expr === ex.id
                            ? 'bg-[#567A60] text-white border-[#567A60]'
                            : 'bg-white dark:bg-[#1C241F] text-[#4D574F] dark:text-[#B4C0B6] border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]'
                        }`}
                      >
                        {ex.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Outfit Color */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#364038] dark:text-[#B9C5BB]">Indumentaria</label>
                  <div className="flex items-center gap-2">
                    {PORTRAIT_OUTFIT_COLORS.map((oc) => (
                      <button
                        key={oc.id}
                        type="button"
                        onClick={() => setPortraitCfg((prev) => ({ ...prev, outfit: oc.id }))}
                        title={oc.label}
                        style={{ backgroundColor: oc.hex }}
                        className={`w-7 h-7 rounded-full border border-[#D4CFC2] dark:border-[#344139] flex items-center justify-center ${
                          portraitCfg.outfit === oc.id ? 'ring-2 ring-offset-2 ring-[#567A60]' : ''
                        }`}
                      >
                        {portraitCfg.outfit === oc.id && (
                          <Check className={`w-3 h-3 ${oc.id === 'o1' ? 'text-[#121814] dark:text-[#F1F4F1]' : 'text-white'}`} />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== MODE 2: UPLOAD PHOTO ==================== */}
          {mode === 'photo' && (
            <div className="space-y-4">
              <div className="p-6 border-2 border-dashed border-[#D8D3C6] rounded-2xl bg-[#FAF8F3] dark:bg-[#171E1A] text-center space-y-3">
                <Upload className="w-7 h-7 text-[#455047] dark:text-[#A8B5AA] mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#121814] dark:text-[#F1F4F1]">
                    Subí una foto desde tu dispositivo
                  </p>
                  <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                    La imagen se recorta en cuadrado y se optimiza automáticamente para cargarse al instante en todas las tareas.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851]"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Elegir foto (JPG / PNG / WebP)
                  </button>
                  {googlePhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setUploadedPhoto(googlePhotoUrl)}
                      className="px-3.5 py-2 text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#EFECE4] dark:hover:bg-[#2A362E]"
                    >
                      Usar foto de Google
                    </button>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
              </div>
              {photoError && <p className="text-xs text-[#D45B43]">{photoError}</p>}
            </div>
          )}

          {/* ==================== MODE 3: STYLED MONOGRAM ==================== */}
          {mode === 'monogram' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#364038] dark:text-[#B9C5BB]">Paleta de color</label>
                <div className="flex flex-wrap gap-2.5">
                  {AVATAR_BG_PRESETS.map((bg) => (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => setMonoBg(bg.id)}
                      title={bg.label}
                      style={{ backgroundImage: `linear-gradient(135deg, ${bg.from}, ${bg.to})` }}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-transform ${
                        monoBg === bg.id ? 'ring-2 ring-offset-2 ring-[#567A60] scale-110' : 'hover:scale-105'
                      }`}
                    >
                      {monoBg === bg.id && <Check className="w-4 h-4 text-white" />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#364038] dark:text-[#B9C5BB]">Estilo del marco</label>
                <div className="flex items-center gap-2">
                  {(
                    [
                      { id: 'rings', label: 'Aro editorial' },
                      { id: 'grid', label: 'Destello suave' },
                      { id: 'clean', label: 'Minimalista' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setMonoPat(p.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-xl border ${
                        monoPat === p.id
                          ? 'bg-[#567A60] text-white border-[#567A60]'
                          : 'bg-white dark:bg-[#1C241F] text-[#4D574F] dark:text-[#B4C0B6] border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[#EFECE4] dark:border-[#27322B]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || !nameDraft.trim()}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-60 shadow-sm"
            >
              {saving ? 'Guardando perfil...' : 'Guardar avatar y perfil'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
