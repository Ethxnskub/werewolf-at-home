import type { Language, ModeratorView } from '../api';
import { pick } from '../i18n';

/** Players who lost their session and want their seat back, in the lobby or mid-game. */
export function ReconnectRequests({
  requests,
  lang,
  send
}: {
  requests: ModeratorView['reconnectRequests'] | undefined;
  lang: Language;
  send: (event: string, payload?: unknown) => Promise<void>;
}) {
  if (!requests || requests.length === 0) return null;
  return (
    <section className="panel">
      <div className="panel-head">
        <h3>{pick(lang, 'Reconnect requests', 'คำขอ reconnect')}</h3>
        <span className="pill pill-warn">{requests.length}</span>
      </div>
      <ul className="list">
        {requests.map((r) => (
          <li key={r.id} className="list-item">
            <span className="grow name">{r.name}</span>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => send('reconnect.decide', { requestId: r.id, approve: true })}>
              {pick(lang, 'Approve', 'อนุมัติ')}
            </button>
            <button type="button" className="btn btn-sm btn-danger" onClick={() => send('reconnect.decide', { requestId: r.id, approve: false })}>
              {pick(lang, 'Deny', 'ปฏิเสธ')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
