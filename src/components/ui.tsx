import { useEffect, useState, type CSSProperties } from 'react';
import type { Language } from '../api';

export { Icon, type IconName } from './icons';

export function MoonMark({ size = 22 }: { size?: number }) {
  return (
    <svg className="moon-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d="M21.6 3.6A12.8 12.8 0 1 0 28.4 21 10.2 10.2 0 0 1 21.6 3.6Z" fill="currentColor" />
      <path d="M25 7.2l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8.8-2.1Z" fill="currentColor" />
    </svg>
  );
}

export function BrandMark({ sub }: { sub?: string }) {
  return (
    <div className="brand">
      <span className="brand-mark">
        <span className="brand-seal">
          <MoonMark size={18} />
        </span>
        <span className="brand-name">Moonlit Village</span>
      </span>
      {sub ? <span className="brand-sub">{sub}</span> : null}
    </div>
  );
}

export function LangToggle({ lang, onChange }: { lang: Language; onChange: (lang: Language) => void }) {
  // Set by the first switch, so the thumb rests when the page opens.
  const [moved, setMoved] = useState<Language | null>(null);
  const choose = (next: Language) => {
    if (next === lang) return;
    setMoved(next);
    onChange(next);
  };
  return (
    <div className="lang-toggle" role="group" aria-label="Language" data-active={lang} data-moved={moved ?? undefined}>
      <span className="lang-toggle-thumb" aria-hidden="true" />
      <button type="button" aria-pressed={lang === 'en'} onClick={() => choose('en')}>
        EN
      </button>
      <button type="button" aria-pressed={lang === 'th'} onClick={() => choose('th')}>
        ไทย
      </button>
    </div>
  );
}

export function QrCode({ value, size = 132, label }: { value: string; size?: number; label?: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let cancelled = false;
    void import('qrcode')
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(value, { width: size * 2, margin: 1, color: { dark: '#0c1714', light: '#f4f1e8' } })
      )
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setSrc('');
      });
    return () => {
      cancelled = true;
    };
  }, [value, size]);
  // Holds its place while the code is drawn, so nothing around it moves.
  if (!src) return <span className="qr-code qr-code-blank" style={{ '--qr-size': `${size}px` } as CSSProperties} aria-hidden="true" />;
  return <img className="qr-code" src={src} width={size} height={size} alt={label ?? 'QR code'} />;
}
