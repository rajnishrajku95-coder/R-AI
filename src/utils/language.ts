import type { LanguageTag } from '../types/chat.ts';

const HINGLISH_WORDS = new Set([
  'kya',
  'kaise',
  'kaisa',
  'kaisi',
  'hai',
  'hain',
  'hoon',
  'hu',
  'mujhe',
  'mera',
  'meri',
  'mere',
  'tum',
  'aap',
  'nahi',
  'haan',
  'batao',
  'bataiye',
  'samjhao',
  'karna',
  'karo',
  'kyu',
  'kyon',
  'bahut',
  'accha',
  'achha',
  'theek',
  'namaste',
  'shukriya',
  'dhanyavaad',
  'yaar',
  'dost',
  'chahiye',
  'madad',
]);

export function detectClientLanguage(text: string): LanguageTag {
  if (/[\u0900-\u097F]/.test(text)) {
    return 'hi';
  }
  const words = text
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  let hits = 0;
  for (const w of words) {
    if (HINGLISH_WORDS.has(w)) {
      hits += 1;
    }
  }
  if (hits >= 2 || (words.length <= 4 && hits >= 1)) {
    return 'hinglish';
  }
  return 'en';
}

export function formatLanguageLabel(lang?: LanguageTag): string {
  if (lang === 'hi') return 'Hindi';
  if (lang === 'hinglish') return 'Hinglish';
  return 'English';
}

export function formatMessageTime(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function getDateGroupLabel(timestamp: number): 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Older' {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 24 * 60 * 60 * 1000;

  if (timestamp >= startOfToday) return 'Today';
  if (timestamp >= startOfToday - oneDay) return 'Yesterday';
  if (timestamp >= startOfToday - 7 * oneDay) return 'Previous 7 Days';
  return 'Older';
}

export function generateConversationTitle(firstPrompt: string): string {
  const clean = firstPrompt.replace(/\s+/g, ' ').trim();
  if (!clean) return 'New chat';
  return clean.length > 42 ? `${clean.slice(0, 42)}…` : clean;
}
