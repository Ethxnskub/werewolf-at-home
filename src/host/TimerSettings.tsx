import { useEffect, useState } from 'react';
import { DEFAULT_TIMERS, TIMER_CHOICES, type GameTimers } from '../../shared/timers';
import type { GameSettings, Language } from '../api';
import { pick } from '../i18n';
import { Icon } from '../components/ui';
import type { Send } from '../room/useSend';

function durationText(seconds: number, lang: Language): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [
    minutes > 0 && pick(lang, `${minutes} min`, `${minutes} นาที`),
    rest > 0 && pick(lang, `${rest} sec`, `${rest} วินาที`)
  ]
    .filter(Boolean)
    .join(' ');
}

/** How long a day, a nomination and a vote last, and a turn at night where nobody runs it. */
export function TimerSettings({
  settings,
  lang,
  send
}: {
  settings: GameSettings;
  lang: Language;
  send: Send;
}) {
  const saved = settings.timers ?? DEFAULT_TIMERS;
  // Shows the choice right away; the server's answer then replaces it.
  const [picked, setPicked] = useState<Partial<GameTimers>>({});
  const { day, nomination, vote, turn } = saved;
  useEffect(() => setPicked({}), [day, nomination, vote, turn]);

  const rows: Array<{ key: keyof GameTimers; label: string; hint: string }> = [
    {
      key: 'day',
      label: pick(lang, 'Day', 'กลางวัน'),
      hint: pick(lang, 'Time to talk before night falls.', 'เวลาพูดคุยก่อนเข้ากลางคืน')
    },
    {
      key: 'nomination',
      label: pick(lang, 'Nomination', 'การเสนอชื่อ'),
      hint: pick(lang, 'Time for someone to second it.', 'เวลารอให้มีคนรับรอง')
    },
    { key: 'vote', label: pick(lang, 'Vote', 'การโหวต'), hint: pick(lang, 'Time to cast a vote.', 'เวลาลงคะแนน') },
    ...(settings.auto
      ? [
          {
            key: 'turn' as const,
            label: pick(lang, 'Turn at night', 'ตาตอนกลางคืน'),
            hint: pick(lang, 'Then the night goes on without them.', 'ครบเวลาแล้วกลางคืนจะดำเนินต่อ')
          }
        ]
      : [])
  ];

  const change = async (key: keyof GameTimers, seconds: number) => {
    setPicked((current) => ({ ...current, [key]: seconds }));
    await send('settings.update', { timers: { [key]: seconds } });
    setPicked({});
  };

  return (
    <div className="settings-group" role="group" aria-label={pick(lang, 'Timers', 'ตัวจับเวลา')}>
      {rows.map(({ key, label, hint }) => (
        <label key={key} className="switch-row">
          <span className="switch-copy">
            <span>{label}</span>
            <small>{hint}</small>
          </span>
          <span className="timer-select">
            {/* A select is as wide as its longest choice. This text sizes the box instead. */}
            <span className="timer-value" aria-hidden="true">
              {durationText(picked[key] ?? saved[key] ?? DEFAULT_TIMERS[key], lang)}
            </span>
            <select value={picked[key] ?? saved[key] ?? DEFAULT_TIMERS[key]} onChange={(e) => void change(key, Number(e.target.value))}>
              {TIMER_CHOICES[key].map((seconds) => (
                <option key={seconds} value={seconds}>
                  {durationText(seconds, lang)}
                </option>
              ))}
            </select>
            <Icon name="chevron-down" size={16} />
          </span>
        </label>
      ))}
    </div>
  );
}
