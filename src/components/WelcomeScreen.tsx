import { ArrowUpRight } from 'lucide-react';
import { RaiLogo } from './RaiLogo.tsx';

interface WelcomeScreenProps {
  onSelectPrompt: (prompt: string) => void;
}

const STARTER_PROMPTS = [
  {
    kicker: 'English · Explanation',
    title: 'Explain quantum computing with a daily-life analogy',
    prompt: 'Explain quantum computing simply using an everyday analogy.',
  },
  {
    kicker: 'हिन्दी · रचनात्मक लेखन',
    title: 'बारिश और चाय पर एक प्यारी सी हिंदी कविता सुनाओ',
    prompt: 'बारिश और चाय पर एक प्यारी और सकारात्मक हिंदी कविता सुनाओ।',
  },
  {
    kicker: 'Hinglish · Learning',
    title: 'Mujhe Python loops aasan bhasha mein samjhao',
    prompt: 'Mujhe Python ke for aur while loops aasan bhasha mein example ke saath samjhao.',
  },
  {
    kicker: 'हिन्दी · सेहत और दिनचर्या',
    title: 'सुबह की स्वस्थ और ऊर्जावान दिनचर्या के 5 आसान सुझाव दें',
    prompt: 'सुबह की स्वस्थ और ऊर्जावान दिनचर्या के 5 आसान सुझाव हिंदी में दें।',
  },
];

export function WelcomeScreen({ onSelectPrompt }: WelcomeScreenProps) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-6 sm:px-6 sm:py-12">
      <div className="mb-6 sm:mb-8 text-center">
        <div className="mb-4 inline-flex items-center justify-center">
          <RaiLogo size={54} />
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl text-balance">
          Namaste! I&apos;m NEXAI
        </h1>
        <p className="mx-auto mt-2.5 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-400 sm:text-base">
          Your friendly bilingual assistant. Type or speak in English, हिन्दी, or Hinglish — I&apos;ll automatically understand and reply in your language.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
        {STARTER_PROMPTS.map((item) => (
          <button
            key={item.title}
            type="button"
            onClick={() => onSelectPrompt(item.prompt)}
            className="group flex min-h-[80px] flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-teal-600/50 hover:bg-slate-50 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-teal-500/50 dark:hover:bg-slate-900"
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                {item.kicker}
              </span>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-teal-700 dark:group-hover:text-teal-400" />
            </div>
            <span className="mt-2 text-sm font-medium leading-snug text-slate-800 dark:text-slate-200">
              {item.title}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
