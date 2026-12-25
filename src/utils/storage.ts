import type { Conversation, UserPreferences } from '../types/chat.ts';

const CONVERSATIONS_KEY = 'rai_conversations_v1';
const ACTIVE_CHAT_KEY = 'rai_active_chat_v1';
const PREFERENCES_KEY = 'rai_preferences_v1';

const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'light',
  autoSpeak: false,
  voice: 'Kore',
};

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is Conversation =>
        Boolean(c) &&
        typeof c === 'object' &&
        typeof (c as Conversation).id === 'string' &&
        typeof (c as Conversation).title === 'string' &&
        Array.isArray((c as Conversation).messages),
    );
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  try {
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(conversations));
  } catch {
    // Ignore storage quota errors silently
  }
}

export function loadActiveChatId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_CHAT_KEY);
  } catch {
    return null;
  }
}

export function saveActiveChatId(id: string | null): void {
  try {
    if (id) {
      localStorage.setItem(ACTIVE_CHAT_KEY, id);
    } else {
      localStorage.removeItem(ACTIVE_CHAT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (!raw) {
      const prefersDark =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      return { ...DEFAULT_PREFERENCES, theme: prefersDark ? 'dark' : 'light' };
    }
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      autoSpeak: Boolean(parsed.autoSpeak),
      voice:
        parsed.voice && ['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir'].includes(parsed.voice)
          ? parsed.voice
          : 'Kore',
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}
