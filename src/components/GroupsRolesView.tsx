import React, { useState } from 'react';
import {
  Users,
  Plus,
  KeyRound,
  Copy,
  Check,
  Shield,
  Crown,
  UserPlus,
  Trash2,
  Search,
  Mail,
  MessageSquare,
  Sparkles,
  UserCheck,
  UserMinus,
  Handshake,
} from 'lucide-react';
import type {
  CompanionConnection,
  GroupMember,
  GroupRef,
  GroupRole,
  UserProfile,
  WorkGroup,
} from '../types/pomotask';
import { UserAvatar } from './UserAvatar';
import type { AvatarLookupMap } from './TaskDetailDrawer';

interface GroupsRolesViewProps {
  currentUserId: string;
  isGlobalAdmin: boolean;
  groupRefs: GroupRef[];
  activeGroup: WorkGroup | null;
  activeGroupMembers: GroupMember[];
  directoryUsers: UserProfile[];
  connections: CompanionConnection[];
  avatarMap: AvatarLookupMap;
  onOpenProfileEditor: () => void;
  onSelectGroupWorkspace: (groupId: string) => void;
  onCreateGroup: (name: string, description: string) => Promise<void>;
  onJoinGroupByCode: (code: string) => Promise<void>;
  onAddTeammate: (target: UserProfile, role: GroupRole) => Promise<void>;
  onChangeMemberRole: (memberUid: string, role: GroupRole) => Promise<void>;
  onRemoveMember: (memberUid: string) => Promise<void>;
  onToggleGlobalAdmin: (targetUid: string, makeAdmin: boolean) => Promise<void>;
  onRequestSendInviteEmail: (email: string, groupName: string, inviteCode: string) => void;
  onStartDirectChatWithUser: (target: UserProfile) => void;
  onAddCompanion: (target: UserProfile) => Promise<void>;
  onRemoveCompanion: (connectionId: string) => Promise<void>;
}

export const GroupsRolesView: React.FC<GroupsRolesViewProps> = ({
  currentUserId,
  isGlobalAdmin,
  groupRefs,
  activeGroup,
  activeGroupMembers,
  directoryUsers,
  connections,
  avatarMap,
  onOpenProfileEditor,
  onSelectGroupWorkspace,
  onCreateGroup,
  onJoinGroupByCode,
  onAddTeammate,
  onChangeMemberRole,
  onRemoveMember,
  onToggleGlobalAdmin,
  onRequestSendInviteEmail,
  onStartDirectChatWithUser,
  onAddCompanion,
  onRemoveCompanion,
}) => {
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [selectedAddUserId, setSelectedAddUserId] = useState('');
  const [selectedAddRole, setSelectedAddRole] = useState<GroupRole>('member');
  const [userSearch, setUserSearch] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');

  const [busyCompanionUid, setBusyCompanionUid] = useState<string | null>(null);

  const currentMemberRecord = activeGroupMembers.find((m) => m.uid === currentUserId);
  const canManageActiveGroup = isGlobalAdmin || currentMemberRecord?.role === 'leader';

  const connectionByPeerUid = new Map<string, CompanionConnection>();
  for (const conn of connections) {
    const peerUid = conn.participants.find((uid) => uid !== currentUserId);
    if (peerUid) connectionByPeerUid.set(peerUid, conn);
  }

  const companionItems = connections
    .map((conn) => {
      const peerUid = conn.participants.find((uid) => uid !== currentUserId) || '';
      const peerNameFromConn =
        conn.participants[0] === peerUid ? conn.participantAName : conn.participantBName;
      const profile = directoryUsers.find((u) => u.uid === peerUid);
      return {
        connectionId: conn.id,
        uid: peerUid,
        displayName: avatarMap[peerUid]?.displayName || profile?.displayName || peerNameFromConn,
        photoUrl: avatarMap[peerUid]?.photoUrl || profile?.photoUrl || '',
        profile:
          profile ||
          ({
            uid: peerUid,
            displayName: avatarMap[peerUid]?.displayName || peerNameFromConn,
            photoUrl: avatarMap[peerUid]?.photoUrl || '',
            appRole: 'member',
            isDiscoverable: true,
          } as UserProfile),
      };
    })
    .filter((item) => Boolean(item.uid));

  const nonMembers = directoryUsers.filter(
    (u) => !activeGroupMembers.some((m) => m.uid === u.uid)
  );

  const filteredDirectoryUsers = directoryUsers.filter((u) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.trim().toLowerCase();
    return u.displayName.toLowerCase().includes(q);
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    setCreating(true);
    setFeedback(null);
    try {
      await onCreateGroup(groupName.trim(), groupDesc.trim());
      setGroupName('');
      setGroupDesc('');
      setFeedback('Grupo creado y seleccionado como espacio activo.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'No se pudo crear el grupo.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setJoining(true);
    setFeedback(null);
    try {
      await onJoinGroupByCode(joinCode.trim());
      setJoinCode('');
      setFeedback('Te uniste al grupo correctamente.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'No se pudo validar el código.');
    } finally {
      setJoining(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!activeGroup?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(activeGroup.inviteCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard API fallback ignored
    }
  };

  const handleAddMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = nonMembers.find((u) => u.uid === selectedAddUserId);
    if (!target) return;
    await onAddTeammate(target, selectedAddRole);
    setSelectedAddUserId('');
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-[#E4E0D5] dark:border-[#2C3730] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#121814] dark:text-[#F1F4F1]">Equipos, Compañeros y Roles</h2>
          <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5">
            Armá equipos independientes, compartí códigos de invitación, conectá compañeros y designá jefes de grupo.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenProfileEditor}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#2E4836] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-xl hover:bg-[#DCE5DC] transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
          Personalizar mi avatar / foto
        </button>
      </div>

      {feedback && (
        <div className="px-4 py-3 bg-[#1F2721] text-white text-xs rounded-xl flex items-center justify-between shadow-sm">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-[#C5C8BF] hover:text-white">
            Cerrar
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={handleCreate} className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 space-y-3.5 shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
          <div className="flex items-center gap-2 text-[#121814] dark:text-[#F1F4F1] font-display font-bold text-sm">
            <Plus className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
            Crear nuevo grupo de trabajo
          </div>
          <input
            type="text"
            required
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Nombre del equipo (ej. Producto Q2)"
            maxLength={120}
            className="w-full px-3.5 py-2 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
          />
          <input
            type="text"
            value={groupDesc}
            onChange={(e) => setGroupDesc(e.target.value)}
            placeholder="Objetivo o descripción breve (opcional)"
            maxLength={500}
            className="w-full px-3.5 py-2 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
          />
          <button
            type="submit"
            disabled={creating || !groupName.trim()}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-60 shadow-sm"
          >
            {creating ? 'Creando grupo...' : 'Crear grupo'}
          </button>
        </form>

        <form onSubmit={handleJoin} className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl p-5 space-y-3.5 flex flex-col justify-between shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-[#121814] dark:text-[#F1F4F1] font-display font-bold text-sm">
              <KeyRound className="w-4 h-4 text-[#5F7B88] dark:text-[#A5C3D2]" />
              Unirse mediante código de invitación
            </div>
            <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
              Pedile al jefe del grupo su código (ej. PM8K4X9A) para incorporarte al tablero, tareas y chat del equipo.
            </p>
            <input
              type="text"
              required
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Código del grupo"
              maxLength={32}
              className="w-full px-3.5 py-2 text-sm font-mono uppercase bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
            />
          </div>
          <div>
            <button
              type="submit"
              disabled={joining || !joinCode.trim()}
              className="px-4 py-2 text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] bg-[#EFECE4] dark:bg-[#232D27] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#E4E0D5] disabled:opacity-60"
            >
              {joining ? 'Validando...' : 'Unirme al grupo'}
            </button>
          </div>
        </form>
      </div>

      {/* ==================== MY GROUPS + ACTIVE GROUP MEMBERS ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-4 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
          <div className="px-5 py-3.5 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">Mis grupos</h3>
            <span className="font-mono text-xs text-[#3E4840] dark:text-[#B0BCB2] tabular-nums">{groupRefs.length}</span>
          </div>
          <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B]">
            {groupRefs.length === 0 ? (
              <p className="px-5 py-8 text-xs text-[#455047] dark:text-[#A8B5AA] text-center">
                Todavía no pertenecés a ningún grupo.
              </p>
            ) : (
              groupRefs.map((grp) => {
                const isSelected = activeGroup?.id === grp.groupId;
                return (
                  <button
                    key={grp.groupId}
                    type="button"
                    onClick={() => onSelectGroupWorkspace(grp.groupId)}
                    className={`w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-[#DCE5DC] dark:bg-[#233529] text-[#243B2B] dark:text-[#BFE3C8]' : 'hover:bg-[#FAF8F3] dark:hover:bg-[#232D27] text-[#121814] dark:text-[#F1F4F1]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{grp.groupName}</p>
                      <p className={`text-xs ${isSelected ? 'text-[#3B5944] dark:text-[#9FD3AD]' : 'text-[#3E4840] dark:text-[#B0BCB2]'}`}>
                        {grp.role === 'leader' ? 'Jefe de grupo' : 'Miembro'}
                      </p>
                    </div>
                    <Users className="w-4 h-4 shrink-0 opacity-75" />
                  </button>
                );
              })
            )}
          </div>
        </section>

        <section className="lg:col-span-8 bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
          {!activeGroup ? (
            <div className="p-10 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
              Seleccioná uno de tus grupos a la izquierda para administrar miembros, permisos e invitaciones.
            </div>
          ) : (
            <div>
              <div className="px-6 py-4 border-b border-[#EFECE4] dark:border-[#27322B] bg-[#FAF8F3] dark:bg-[#171E1A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-[#121814] dark:text-[#F1F4F1]">
                    {activeGroup.name}
                  </h3>
                  {activeGroup.description && (
                    <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5">{activeGroup.description}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">Código:</span>
                  <span className="font-mono text-xs font-bold text-[#121814] dark:text-[#F1F4F1]">
                    {activeGroup.inviteCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#EFECE4] dark:hover:bg-[#2A362E] text-[#4D574F] dark:text-[#B4C0B6] rounded-lg"
                  >
                    {copiedCode ? <Check className="w-3 h-3 text-[#567A60] dark:text-[#86BF96]" /> : <Copy className="w-3 h-3" />}
                    {copiedCode ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              </div>

              {canManageActiveGroup && nonMembers.length > 0 && (
                <form
                  onSubmit={handleAddMemberSubmit}
                  className="px-6 py-3.5 bg-[#FAF8F3]/70 dark:bg-[#171E1A]/75 border-b border-[#EFECE4] dark:border-[#27322B] flex flex-wrap items-center gap-2.5"
                >
                  <select
                    value={selectedAddUserId}
                    onChange={(e) => setSelectedAddUserId(e.target.value)}
                    className="flex-1 min-w-[180px] px-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
                  >
                    <option value="">Sumar usuario registrado al grupo...</option>
                    {nonMembers.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName}
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedAddRole}
                    onChange={(e) => setSelectedAddRole(e.target.value as GroupRole)}
                    className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1]"
                  >
                    <option value="member">Miembro</option>
                    <option value="leader">Jefe de grupo</option>
                  </select>
                  <button
                    type="submit"
                    disabled={!selectedAddUserId}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-50"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Agregar
                  </button>
                </form>
              )}

              <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B]">
                {activeGroupMembers.map((m) => (
                  <div key={m.uid} className="px-6 py-3.5 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        uid={m.uid}
                        name={avatarMap[m.uid]?.displayName || m.displayName}
                        photoUrl={avatarMap[m.uid]?.photoUrl || m.photoUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#121814] dark:text-[#F1F4F1] flex items-center gap-1.5">
                          <span className="truncate">{avatarMap[m.uid]?.displayName || m.displayName}</span>
                          {m.role === 'leader' && (
                            <Crown className="w-3.5 h-3.5 text-[#B37E34] shrink-0" />
                          )}
                        </p>
                        <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                          {m.role === 'leader'
                            ? 'Jefe de grupo (gestiona roles y delega tareas)'
                            : 'Miembro del equipo (puede crear y delegar tareas bidireccionalmente)'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {canManageActiveGroup ? (
                        <>
                          <select
                            value={m.role}
                            onChange={(e) =>
                              void onChangeMemberRole(m.uid, e.target.value as GroupRole)
                            }
                            className="px-2.5 py-1 text-xs bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-lg text-[#121814] dark:text-[#F1F4F1]"
                          >
                            <option value="member">Miembro</option>
                            <option value="leader">Jefe de grupo</option>
                          </select>
                          {m.uid !== activeGroup.ownerId && (
                            <button
                              type="button"
                              onClick={() => void onRemoveMember(m.uid)}
                              className="p-1.5 text-[#455047] dark:text-[#A8B5AA] hover:text-[#D45B43] rounded-lg"
                              title="Quitar del grupo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                          {m.role === 'leader' ? 'Jefe' : 'Miembro'}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="px-6 py-4 bg-[#FAF8F3] dark:bg-[#171E1A] border-t border-[#EFECE4] dark:border-[#27322B]">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!inviteEmail.trim() || !activeGroup) return;
                    onRequestSendInviteEmail(
                      inviteEmail.trim(),
                      activeGroup.name,
                      activeGroup.inviteCode
                    );
                    setInviteEmail('');
                  }}
                  className="flex flex-col sm:flex-row sm:items-center gap-2.5"
                >
                  <div className="flex items-center gap-2 text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6] shrink-0">
                    <Mail className="w-3.5 h-3.5 text-[#567A60] dark:text-[#86BF96]" />
                    Invitar por Gmail:
                  </div>
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="correo@ejemplo.com"
                    className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:border-[#567A60]"
                  />
                  <button
                    type="submit"
                    disabled={!inviteEmail.trim()}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-50 whitespace-nowrap"
                  >
                    Enviar invitación
                  </button>
                </form>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* ==================== BIDIRECTIONAL COMPANIONS / FRIENDS ==================== */}
      <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
        <div className="px-6 py-4 border-b border-[#EFECE4] dark:border-[#27322B] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#EDF3EE] dark:bg-[#1D2E23]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#DCE5DC] dark:bg-[#233529] text-[#2E4836] dark:text-[#9FD3AD] flex items-center justify-center shrink-0">
              <Handshake className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                Mis Compañeros / Amigos ({companionItems.length})
              </h3>
              <p className="text-xs text-[#364038] dark:text-[#B9C5BB]">
                Conexión bidireccional: vos podés delegarles tareas y subtareas, y ellos también pueden asignarte tareas a vos desde cualquier vista.
              </p>
            </div>
          </div>
        </div>

        <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B]">
          {companionItems.length === 0 ? (
            <p className="px-6 py-7 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
              Todavía no agregaste compañeros. Buscá usuarios abajo y hacé clic en &quot;Agregar compañero&quot; para habilitar la asignación mutua de tareas.
            </p>
          ) : (
            companionItems.map((comp) => (
              <div key={comp.connectionId} className="px-6 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar
                    uid={comp.uid}
                    name={comp.displayName}
                    photoUrl={comp.photoUrl}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#121814] dark:text-[#F1F4F1] truncate">
                      {comp.displayName}
                    </p>
                    <p className="text-xs text-[#567A60] dark:text-[#86BF96] font-medium">
                      Compañero conectado · Asignación mutua activa
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onStartDirectChatWithUser(comp.profile)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Chatear
                  </button>
                  <button
                    type="button"
                    disabled={busyCompanionUid === comp.uid}
                    onClick={async () => {
                      setBusyCompanionUid(comp.uid);
                      try {
                        await onRemoveCompanion(comp.connectionId);
                        setFeedback(`Se eliminó la conexión con ${comp.displayName}.`);
                      } finally {
                        setBusyCompanionUid(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#D45B43] bg-white dark:bg-[#1C241F] border border-[#F2CEC6] dark:border-[#5D332D] rounded-xl hover:bg-[#FCEEEB] disabled:opacity-50"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                    Quitar
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* ==================== SEARCHABLE USER DIRECTORY ==================== */}
      <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
        <div className="px-6 py-4 border-b border-[#EFECE4] dark:border-[#27322B] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FAF8F3] dark:bg-[#171E1A]">
          <div>
            <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
              Buscar usuarios registrados en PomoTask
            </h3>
            <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
              Agregá compañeros para asignarse tareas mutuamente, sumalos a tu grupo activo o iniciá un mensaje directo.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#9CA39B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Buscar por nombre..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:border-[#567A60]"
            />
          </div>
        </div>

        <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B] max-h-80 overflow-y-auto">
          {filteredDirectoryUsers.length === 0 ? (
            <p className="px-6 py-8 text-center text-xs text-[#455047] dark:text-[#A8B5AA]">
              No se encontraron usuarios con ese criterio. Invitá a alguien nuevo por correo electrónico arriba.
            </p>
          ) : (
            filteredDirectoryUsers.map((u) => {
              const isSelf = u.uid === currentUserId;
              const isMemberOfActive = activeGroupMembers.some((m) => m.uid === u.uid);
              const existingConn = connectionByPeerUid.get(u.uid);
              return (
                <div key={u.uid} className="px-6 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      uid={u.uid}
                      name={avatarMap[u.uid]?.displayName || u.displayName}
                      photoUrl={avatarMap[u.uid]?.photoUrl || u.photoUrl}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#121814] dark:text-[#F1F4F1] truncate">
                        {avatarMap[u.uid]?.displayName || u.displayName} {isSelf && '(Vos)'}
                      </p>
                      <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                        {u.appRole === 'admin' ? 'Administrador' : 'Usuario'}
                        {existingConn ? ' · Compañero conectado' : ''}
                        {activeGroup && isMemberOfActive ? ` · Ya en ${activeGroup.name}` : ''}
                      </p>
                    </div>
                  </div>
                  {!isSelf && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {existingConn ? (
                        <button
                          type="button"
                          disabled={busyCompanionUid === u.uid}
                          onClick={async () => {
                            setBusyCompanionUid(u.uid);
                            try {
                              await onRemoveCompanion(existingConn.id);
                              setFeedback(`Quitaste a ${u.displayName} de tus compañeros.`);
                            } finally {
                              setBusyCompanionUid(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#2E4836] dark:text-[#9FD3AD] bg-[#E9F0EA] dark:bg-[#1E2E24] border border-[#C8D9CB] dark:border-[#334D3C] rounded-xl hover:bg-[#DCE5DC] disabled:opacity-50"
                          title="Clic para desconectar"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Compañero
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyCompanionUid === u.uid}
                          onClick={async () => {
                            setBusyCompanionUid(u.uid);
                            try {
                              await onAddCompanion(u);
                              setFeedback(
                                `Ahora sos compañero de ${u.displayName}. Ya pueden asignarse tareas mutuamente.`
                              );
                            } finally {
                              setBusyCompanionUid(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] disabled:opacity-50"
                        >
                          <Handshake className="w-3.5 h-3.5" />
                          Agregar compañero
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onStartDirectChatWithUser(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#4D574F] dark:text-[#B4C0B6] bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Chatear
                      </button>
                      {activeGroup && canManageActiveGroup && !isMemberOfActive && (
                        <button
                          type="button"
                          onClick={() => void onAddTeammate(u, 'member')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#121814] dark:text-[#F1F4F1] bg-[#EFECE4] dark:bg-[#232D27] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl hover:bg-[#E4E0D5]"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Sumar al grupo
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* ==================== GLOBAL ADMIN RBAC PANEL ==================== */}
      {isGlobalAdmin && (
        <section className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
          <div className="px-6 py-4 border-b border-[#EFECE4] dark:border-[#27322B] flex items-center justify-between bg-[#FAF8F3] dark:bg-[#171E1A]">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
              <div>
                <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                  Panel de Administrador Global — Designación de Roles
                </h3>
                <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                  Designá o revocá el rol de Administrador para otros integrantes de la plataforma.
                </p>
              </div>
            </div>
            <span className="font-mono text-xs text-[#3E4840] dark:text-[#B0BCB2] tabular-nums">
              {directoryUsers.length} usuarios
            </span>
          </div>

          <div className="divide-y divide-[#EFECE4] dark:divide-[#27322B]">
            {directoryUsers.map((u) => {
              const isSelf = u.uid === currentUserId;
              const isUserAdmin = u.appRole === 'admin';
              return (
                <div key={u.uid} className="px-6 py-3 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      uid={u.uid}
                      name={avatarMap[u.uid]?.displayName || u.displayName}
                      photoUrl={avatarMap[u.uid]?.photoUrl || u.photoUrl}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#121814] dark:text-[#F1F4F1] truncate">
                        {avatarMap[u.uid]?.displayName || u.displayName} {isSelf && '(Vos)'}
                      </p>
                      <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                        Rol global: {isUserAdmin ? 'Administrador' : 'Miembro estándar'}
                      </p>
                    </div>
                  </div>
                  {!isSelf && (
                    <button
                      type="button"
                      onClick={() => void onToggleGlobalAdmin(u.uid, !isUserAdmin)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                        isUserAdmin
                          ? 'bg-white dark:bg-[#1C241F] text-[#4D574F] dark:text-[#B4C0B6] border-[#E4E0D5] dark:border-[#2C3730] hover:bg-[#FAF8F3] dark:hover:bg-[#232D27]'
                          : 'bg-[#567A60] text-white border-[#567A60] hover:bg-[#486851]'
                      }`}
                    >
                      {isUserAdmin ? 'Cambiar a Miembro' : 'Designar Administrador'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
