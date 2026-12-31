import type { Language, ModeratorView } from '../api';
import { pick } from '../i18n';

type Spectators = ModeratorView['spectators'];

export function spectatorsWaiting(spectators: Spectators): boolean {
  return spectators.some((s) => s.connected && s.access === 'pending');
}

/** Who is watching, and whether the moderator lets them see every role. */
export function SpectatorsPanel({
  spectators,
  lang,
  send
}: {
  spectators: Spectators;
  lang: Language;
  send: (event: string, payload?: unknown) => Promise<void>;
}) {
  const watching = spectators.filter((s) => s.connected);
  if (watching.length === 0) return null;
  const decide = (spectatorId: string, approve: boolean) => void send('spectator.decide', { spectatorId, approve });
  return (
    <section className="panel">
      <div className="panel-head">
        <h3>{pick(lang, 'Spectators', 'ผู้ชม')}</h3>
        <span className={`pill ${spectatorsWaiting(watching) ? 'pill-warn' : ''}`}>{watching.length}</span>
      </div>
      {spectatorsWaiting(watching) && (
        <p className="small muted">
          {pick(
            lang,
            'Approving shows them every player’s role. Make sure they are not playing on another phone.',
            'หากอนุมัติ ผู้ชมจะเห็นบทบาทของทุกคน ตรวจสอบว่าไม่ได้เล่นอยู่ในมือถืออีกเครื่อง'
          )}
        </p>
      )}
      <ul className="list">
        {watching.map((s) => (
          <li key={s.id} className="list-item one-line">
            <span className="grow name" title={s.name}>{s.name}</span>
            <span className="player-meta">
              {s.access === 'approved' ? (
                <>
                  <span className="pill pill-ok">{pick(lang, 'Sees roles', 'เห็นบทบาท')}</span>
                  <button type="button" className="btn btn-sm" onClick={() => decide(s.id, false)}>
                    {pick(lang, 'Hide roles', 'ซ่อนบทบาท')}
                  </button>
                </>
              ) : (
                <>
                  {s.access === 'denied' && <span className="pill">{pick(lang, 'No roles', 'ไม่เห็นบทบาท')}</span>}
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => decide(s.id, true)}>
                    {pick(lang, 'Approve', 'อนุมัติ')}
                  </button>
                  {s.access === 'pending' && (
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => decide(s.id, false)}>
                      {pick(lang, 'Deny', 'ปฏิเสธ')}
                    </button>
                  )}
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
