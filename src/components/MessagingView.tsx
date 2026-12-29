import React, { useEffect, useRef, useState } from 'react';
import { Hash, Send, MessageSquare } from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ensureDirectChatThread,
  sendDirectChatMessage,
  sendGroupChatMessage,
} from '../lib/firestoreService';
import type {
  DirectMessage,
  GroupMessage,
  GroupRef,
  UserProfile,
} from '../types/pomotask';
import { UserAvatar } from './UserAvatar';
import type { AvatarLookupMap } from './TaskDetailDrawer';

interface MessagingViewProps {
  currentUserId: string;
  currentUserName: string;
  currentUserPhoto: string;
  groupRefs: GroupRef[];
  directoryUsers: UserProfile[];
  avatarMap: AvatarLookupMap;
}

export const MessagingView: React.FC<MessagingViewProps> = ({
  currentUserId,
  currentUserName,
  currentUserPhoto,
  groupRefs,
  directoryUsers,
  avatarMap,
}) => {
  const [channelType, setChannelType] = useState<'group' | 'dm'>(
    groupRefs.length > 0 ? 'group' : 'dm'
  );
  const [selectedGroupId, setSelectedGroupId] = useState<string>(groupRefs[0]?.groupId || '');
  const [selectedPeer, setSelectedPeer] = useState<UserProfile | null>(null);
  const [activeDirectChatId, setActiveDirectChatId] = useState<string | null>(null);

  const [groupMessages, setGroupMessages] = useState<GroupMessage[]>([]);
  const [directMessages, setDirectMessages] = useState<DirectMessage[]>([]);
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const peers = directoryUsers.filter((u) => u.uid !== currentUserId);

  useEffect(() => {
    if (channelType === 'group' && !selectedGroupId && groupRefs.length > 0) {
      setSelectedGroupId(groupRefs[0].groupId);
    }
  }, [channelType, selectedGroupId, groupRefs]);

  useEffect(() => {
    if (channelType !== 'group' || !selectedGroupId) {
      setGroupMessages([]);
      return;
    }
    const path = `groups/${selectedGroupId}/messages`;
    const q = query(
      collection(db, path),
      where('groupId', '==', selectedGroupId),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<GroupMessage, 'id'>) }))
          .sort((a, b) => (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0));
        setGroupMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [channelType, selectedGroupId]);

  useEffect(() => {
    if (channelType !== 'dm' || !activeDirectChatId) {
      setDirectMessages([]);
      return;
    }
    const path = `directChats/${activeDirectChatId}/messages`;
    const q = query(
      collection(db, path),
      where('chatId', '==', activeDirectChatId),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<DirectMessage, 'id'>) }))
          .sort((a, b) => (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0));
        setDirectMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [channelType, activeDirectChatId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [groupMessages.length, directMessages.length]);

  const handleSelectPeer = async (peer: UserProfile) => {
    setChannelType('dm');
    setSelectedPeer(peer);
    const chatId = await ensureDirectChatThread(
      { uid: currentUserId, displayName: currentUserName },
      { uid: peer.uid, displayName: peer.displayName }
    );
    setActiveDirectChatId(chatId);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftText.trim() || sending) return;
    setSending(true);
    try {
      if (channelType === 'group' && selectedGroupId) {
        await sendGroupChatMessage({
          groupId: selectedGroupId,
          senderId: currentUserId,
          senderName: currentUserName,
          senderPhotoUrl: currentUserPhoto,
          text: draftText.trim(),
        });
      } else if (channelType === 'dm' && activeDirectChatId && selectedPeer) {
        await sendDirectChatMessage({
          chatId: activeDirectChatId,
          senderId: currentUserId,
          senderName: currentUserName,
          recipientId: selectedPeer.uid,
          text: draftText.trim(),
        });
      }
      setDraftText('');
    } finally {
      setSending(false);
    }
  };

  const activeGroup = groupRefs.find((g) => g.groupId === selectedGroupId);
  const currentMessages = channelType === 'group' ? groupMessages : directMessages;
  const hasActiveChannel =
    (channelType === 'group' && Boolean(activeGroup)) ||
    (channelType === 'dm' && Boolean(selectedPeer && activeDirectChatId));

  return (
    <div className="space-y-4">
      <div className="pb-4 border-b border-[#E4E0D5] dark:border-[#2C3730]">
        <h2 className="font-display text-xl font-bold text-[#121814] dark:text-[#F1F4F1]">Mensajería en Tiempo Real</h2>
        <p className="text-xs text-[#3E4840] dark:text-[#B0BCB2] mt-0.5">
          Conversá al instante en los canales de tus grupos de trabajo o mediante mensajes directos con otros usuarios.
        </p>
      </div>

      <div className="bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[540px] shadow-[0_2px_10px_rgba(31,39,33,0.03)]">
        <aside className="md:col-span-4 border-b md:border-b-0 md:border-r border-[#E4E0D5] dark:border-[#2C3730] flex flex-col bg-[#EFF1EC] dark:bg-[#151B17]">
          <div className="p-4 space-y-5 overflow-y-auto flex-1">
            <div className="space-y-1.5">
              <p className="px-2 text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">Canales de grupos</p>
              {groupRefs.length === 0 ? (
                <p className="px-2 py-2 text-xs text-[#455047] dark:text-[#A8B5AA]">
                  Creá o unite a un grupo para abrir su canal.
                </p>
              ) : (
                groupRefs.map((grp) => {
                  const active = channelType === 'group' && selectedGroupId === grp.groupId;
                  return (
                    <button
                      key={grp.groupId}
                      type="button"
                      onClick={() => {
                        setChannelType('group');
                        setSelectedGroupId(grp.groupId);
                      }}
                      className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-xl transition-colors text-left ${
                        active
                          ? 'bg-[#DCE5DC] dark:bg-[#233529] text-[#243B2B] dark:text-[#BFE3C8] font-semibold'
                          : 'text-[#4D574F] dark:text-[#B4C0B6] hover:bg-[#E4E8DF] dark:hover:bg-[#202B24]'
                      }`}
                    >
                      <Hash className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{grp.groupName}</span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="space-y-1.5 pt-3 border-t border-[#DFE2D9] dark:border-[#28332C]">
              <p className="px-2 text-xs font-semibold text-[#364038] dark:text-[#B9C5BB]">Mensajes directos</p>
              {peers.length === 0 ? (
                <p className="px-2 py-2 text-xs text-[#455047] dark:text-[#A8B5AA]">
                  Cuando otros usuarios se registren en PomoTask aparecerán aquí.
                </p>
              ) : (
                peers.map((peer) => {
                  const active = channelType === 'dm' && selectedPeer?.uid === peer.uid;
                  return (
                    <button
                      key={peer.uid}
                      type="button"
                      onClick={() => void handleSelectPeer(peer)}
                      className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-xl transition-colors text-left ${
                        active
                          ? 'bg-[#DCE5DC] dark:bg-[#233529] text-[#243B2B] dark:text-[#BFE3C8] font-semibold'
                          : 'text-[#4D574F] dark:text-[#B4C0B6] hover:bg-[#E4E8DF] dark:hover:bg-[#202B24]'
                      }`}
                    >
                      <UserAvatar
                        uid={peer.uid}
                        name={avatarMap[peer.uid]?.displayName || peer.displayName}
                        photoUrl={avatarMap[peer.uid]?.photoUrl || peer.photoUrl}
                        size="xs"
                      />
                      <span className="truncate">
                        {avatarMap[peer.uid]?.displayName || peer.displayName}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </aside>

        <section className="md:col-span-8 flex flex-col h-[540px]">
          {!hasActiveChannel ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#455047] dark:text-[#A8B5AA] space-y-2 bg-[#FAF8F3]/40 dark:bg-[#171E1A]/60">
              <MessageSquare className="w-8 h-8 text-[#C5C8BF]" />
              <p className="text-sm font-medium text-[#4D574F] dark:text-[#B4C0B6]">Seleccioná un grupo o un contacto</p>
              <p className="text-xs max-w-xs">
                Elegí un canal en la columna izquierda para iniciar una conversación sincronizada en tiempo real.
              </p>
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-[#EFECE4] dark:border-[#27322B] flex items-center justify-between bg-[#FAF8F3] dark:bg-[#171E1A]">
                <div className="flex items-center gap-2.5">
                  {channelType === 'group' ? (
                    <Hash className="w-4 h-4 text-[#567A60] dark:text-[#86BF96]" />
                  ) : selectedPeer ? (
                    <UserAvatar
                      uid={selectedPeer.uid}
                      name={avatarMap[selectedPeer.uid]?.displayName || selectedPeer.displayName}
                      photoUrl={avatarMap[selectedPeer.uid]?.photoUrl || selectedPeer.photoUrl}
                      size="sm"
                    />
                  ) : null}
                  <h3 className="font-display text-sm font-bold text-[#121814] dark:text-[#F1F4F1]">
                    {channelType === 'group'
                      ? activeGroup?.groupName
                      : selectedPeer
                        ? avatarMap[selectedPeer.uid]?.displayName || selectedPeer.displayName
                        : ''}
                  </h3>
                </div>
                <span className="text-xs text-[#3E4840] dark:text-[#B0BCB2]">
                  {channelType === 'group' ? 'Canal de equipo' : 'Mensaje directo'}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#FAF8F3]/60 dark:bg-[#212A24]">
                {currentMessages.length === 0 ? (
                  <p className="text-center text-xs text-[#455047] dark:text-[#A8B5AA] py-10">
                    Todavía no hay mensajes en esta conversación. Escribí el primero abajo.
                  </p>
                ) : (
                  currentMessages.map((msg) => {
                    const isMine = msg.senderId === currentUserId;
                    const resolvedName = avatarMap[msg.senderId]?.displayName || msg.senderName;
                    const resolvedPhoto =
                      avatarMap[msg.senderId]?.photoUrl ||
                      ('senderPhotoUrl' in msg ? msg.senderPhotoUrl : '') ||
                      (isMine ? currentUserPhoto : '');
                    return (
                      <div
                        key={msg.id}
                        className={`flex items-end gap-2.5 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}
                      >
                        <UserAvatar
                          uid={msg.senderId}
                          name={resolvedName}
                          photoUrl={resolvedPhoto}
                          size="sm"
                          className="mb-0.5"
                        />
                        <div
                          className={`flex flex-col max-w-[78%] ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <div className="flex items-center gap-2 text-xs text-[#455047] dark:text-[#A8B5AA] mb-1">
                            <span className="font-medium text-[#364038] dark:text-[#B9C5BB]">{resolvedName}</span>
                            <span className="font-mono tabular-nums">
                              {msg.createdAt
                                ? msg.createdAt.toDate().toLocaleTimeString('es-AR', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : 'ahora'}
                            </span>
                          </div>
                          <div
                            className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
                              isMine
                                ? 'bg-[#567A60] text-white'
                                : 'bg-white dark:bg-[#1C241F] border border-[#E4E0D5] dark:border-[#2C3730] text-[#121814] dark:text-[#F1F4F1]'
                            }`}
                          >
                            {msg.text}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="p-4 border-t border-[#E4E0D5] dark:border-[#2C3730] bg-white dark:bg-[#1C241F] flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  placeholder="Escribí un mensaje..."
                  maxLength={2000}
                  className="flex-1 px-3.5 py-2 text-sm bg-[#FAF8F3] dark:bg-[#171E1A] border border-[#E4E0D5] dark:border-[#2C3730] rounded-xl text-[#121814] dark:text-[#F1F4F1] focus:outline-none focus:bg-white dark:focus:bg-[#1C241F] focus:border-[#567A60]"
                />
                <button
                  type="submit"
                  disabled={sending || !draftText.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#567A60] rounded-xl hover:bg-[#486851] transition-colors disabled:opacity-50 shadow-sm"
                >
                  <Send className="w-3.5 h-3.5" />
                  Enviar
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
