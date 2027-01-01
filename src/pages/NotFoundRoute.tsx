import { useNavigate } from 'react-router-dom';
import { NotFoundPage } from '../components/StatusPage';
import { useLanguage } from '../hooks';

export default function NotFoundRoute() {
  const navigate = useNavigate();
  const [lang, setLang] = useLanguage();
  return <NotFoundPage lang={lang} setLang={setLang} onHome={() => navigate('/')} />;
}
