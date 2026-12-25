import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { storage, type Language } from '../api';
import { NotFoundPage } from '../components/StatusPage';

export default function NotFoundRoute() {
  const navigate = useNavigate();
  const [lang, setLangState] = useState<Language>(() => storage.getLang());
  const setLang = (next: Language) => {
    storage.setLang(next);
    setLangState(next);
  };
  return <NotFoundPage lang={lang} setLang={setLang} onHome={() => navigate('/')} />;
}
