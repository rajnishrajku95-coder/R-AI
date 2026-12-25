import {
  Check,
  MessageSquare,
  Moon,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Conversation, VoiceName } from '../types/chat.ts';
import { getDateGroupLabel } from '../utils/language.ts';
import { RaiLogo } from './RaiLogo.tsx';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  desktopOpen: boolean;
  onToggleDesktop: () => void;
  conversations: Conversation[];
  activeId: string | null;
  onSelectChat: (id: string) => void;
  onNewChat: () => void;
  onDeleteChat: (id: string) => void;
  onRenameChat: (id: string, title: string) => void;
  onClearAll: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  voice: VoiceName;
  onChangeVoice: (voice: VoiceName) => void;
}

const GROUP_ORDER: Array<'Today' | 'Yesterday' | 'Previous 7 Days' | 'Older'> = [
  'Today',
  'Yesterday',
  'Previous 7 Days',
  'Older',
];

const VOICES: Array<{ id: VoiceName; label: string }> = [
  { id: 'Kore', label: 'Kore (Warm)' },
  { id: 'Zephyr', label: 'Zephyr (Bright)' },
  { id: 'Puck', label: 'Puck (Friendly)' },
  { id: 'Charon', label: 'Charon (Calm)' },
  { id: 'Fenrir', label: 'Fenrir (Deep)' },
];

export function Sidebar({
  isOpen,
  onClose,
  desktopOpen,
  onToggleDesktop,
  conversations,
  activeId,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onRenameChat,
  onClearAll,
  theme,
  onToggleTheme,
  voice,
  onChangeVoice,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const grouped = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = conversations
      .filter((c) => {
        if (!q) return true;
        if (c.title.toLowerCase().includes(q)) return true;
        return c.messages.some((m) => m.content.toLowerCase().includes(q));
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);

    const groups: Record<(typeof GROUP_ORDER)[number], Conversation[]> = {
      Today: [],
      Yesterday: [],
      'Previous 7 Days': [],
      Older: [],
    };

    for (const conv of filtered) {
      groups[getDateGroupLabel(conv.updatedAt)].push(conv);
    }

    return groups;
  }, [conversations, searchQuery]);

  const startEditing = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const commitEdit = () => {
    if (editingId && editingTitle.trim()) {
      onRenameChat(editingId, editingTitle.trim());
    }
    setEditingId(null);
    setEditingTitle('');
  };

  const hasAnyChats = conversations.length > 0;
  const hasVisibleChats = GROUP_ORDER.some((g) => grouped[g].length > 0);

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-[2px] transition-opacity lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[min(84vw,300px)] shrink-0 flex-col border-r border-slate-200 bg-slate-50 transition-transform duration-200 ease-out dark:border-slate-800 dark:bg-slate-900 lg:static lg:w-[272px] ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        } ${desktopOpen ? 'lg:flex lg:translate-x-0' : 'lg:hidden'}`}
        aria-label="Chat history menu"
      >
        {/* Top Brand + Close (mobile) / Collapse (laptop) */}
        <div className="flex items-center justify-between px-4 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3">
          <div className="flex items-center gap-2.5">
            <RaiLogo size={32} />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              R-AI
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white lg:hidden"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={onToggleDesktop}
            className="hidden min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white lg:flex"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* New Chat + Search */}
        <div className="space-y-2.5 px-3 pb-3">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>New chat</span>
          </button>

          {hasAnyChats && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search history..."
                aria-label="Search chat history"
                className="h-11 sm:h-10 w-full rounded-xl border border-slate-200 bg-white pr-9 pl-9 text-[16px] sm:text-sm text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute top-1/2 right-1.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Conversations List */}
        <div className="flex-1 overflow-y-auto overscroll-y-contain px-3 py-1">
          {!hasAnyChats ? (
            <div className="px-3 py-8 text-center">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                No conversations yet
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400 dark:text-slate-500">
                Your chats in English, Hindi, and Hinglish will be saved here automatically.
              </p>
            </div>
          ) : !hasVisibleChats ? (
            <div className="px-3 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No matching chats found.
            </div>
          ) : (
            <div className="space-y-4 pb-4">
              {GROUP_ORDER.map((groupName) => {
                const items = grouped[groupName];
                if (items.length === 0) return null;
                return (
                  <div key={groupName}>
                    <div className="px-2.5 pb-1.5 text-xs font-medium text-slate-400 dark:text-slate-500">
                      {groupName}
                    </div>
                    <ul className="space-y-1">
                      {items.map((conv) => {
                        const isActive = conv.id === activeId;
                        const isEditing = editingId === conv.id;

                        return (
                          <li key={conv.id} className="group relative">
                            {isEditing ? (
                              <div className="flex min-h-[44px] items-center gap-1 rounded-xl border border-teal-600 bg-white px-2.5 dark:bg-slate-950">
                                <input
                                  type="text"
                                  value={editingTitle}
                                  onChange={(e) => setEditingTitle(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitEdit();
                                    if (e.key === 'Escape') {
                                      setEditingId(null);
                                      setEditingTitle('');
                                    }
                                  }}
                                  onBlur={commitEdit}
                                  autoFocus
                                  className="w-full bg-transparent text-[16px] sm:text-sm text-slate-900 focus:outline-none dark:text-slate-100"
                                  aria-label="Rename conversation"
                                />
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={commitEdit}
                                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-teal-700 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950"
                                  aria-label="Save title"
                                >
                                  <Check className="h-4 w-4" />
                                </button>
                              </div>
                            ) : (
                              <div
                                className={`flex min-h-[44px] items-center gap-1 rounded-xl px-2.5 transition-colors ${
                                  isActive
                                    ? 'bg-slate-200/80 text-slate-900 dark:bg-slate-800 dark:text-white'
                                    : 'text-slate-700 hover:bg-slate-200/50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    onSelectChat(conv.id);
                                    onClose();
                                  }}
                                  className="flex min-w-0 flex-1 items-center gap-2.5 py-2.5 text-left text-sm focus-visible:outline-none"
                                >
                                  <MessageSquare className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
                                  <span className="truncate font-medium">{conv.title}</span>
                                </button>

                                <div
                                  className={`flex shrink-0 items-center gap-0.5 transition-opacity ${
                                    isActive
                                      ? 'opacity-100'
                                      : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      startEditing(conv);
                                    }}
                                    className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-300/60 hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-white"
                                    aria-label={`Rename ${conv.title}`}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onDeleteChat(conv.id);
                                    }}
                                    className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                                    aria-label={`Delete ${conv.title}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Settings & Utilities */}
        <div className="space-y-2 border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-slate-800">
          <div className="flex items-center justify-between gap-2 px-1">
            <label
              htmlFor="rai-voice-select"
              className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
            >
              Voice
            </label>
            <select
              id="rai-voice-select"
              value={voice}
              onChange={(e) => onChangeVoice(e.target.value as VoiceName)}
              className="h-10 sm:h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm sm:text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
            >
              {VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-4 w-4 text-amber-400" />
                  <span>Light mode</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-slate-600" />
                  <span>Dark mode</span>
                </>
              )}
            </button>

            {hasAnyChats && (
              confirmClear ? (
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  onMouseLeave={() => setConfirmClear(false)}
                  className="flex min-h-[44px] items-center justify-center rounded-xl bg-red-600 px-3 text-xs font-medium text-white transition-colors hover:bg-red-700 whitespace-nowrap"
                >
                  Confirm clear
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-400 whitespace-nowrap"
                  aria-label="Clear all chat history"
                  title="Clear all chat history"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
