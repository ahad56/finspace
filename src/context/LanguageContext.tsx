'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import en from '@/i18n/en.json';
import bn from '@/i18n/bn.json';
import { useAuth } from '@/context/AuthContext';

export type LangCode = 'en' | 'bn';
export type TranslationKey = keyof typeof en;

interface LanguageContextValue {
  lang: LangCode;
  setLang: (next: LangCode) => void;
  t: (key: TranslationKey) => string;
}

const DICTIONARIES: Record<LangCode, Record<TranslationKey, string>> = { en, bn };

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => {},
  t: (key) => en[key],
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const [lang, setLangState] = useState<LangCode>('en');

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('finspace_lang') : null;
    if (saved === 'en' || saved === 'bn') {
      setLangState(saved);
    } else if (profile?.language === 'bn' || profile?.language === 'en') {
      setLangState(profile.language);
    }
  }, [profile]);

  const setLang = (next: LangCode) => {
    setLangState(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem('finspace_lang', next);
    }
  };

  const t = (key: TranslationKey) => DICTIONARIES[lang][key] ?? en[key];

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export const useLanguage = () => useContext(LanguageContext);
