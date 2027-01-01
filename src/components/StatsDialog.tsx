import { useCallback, useEffect, useState } from 'react';
import { deletePastGame, fetchStats, type Language, type PastGame, type SocketAuth, type StatsView } from '../api';
import { pick, roleLabel, winnerLabel } from '../i18n';
import { initials } from './Avatar';
import { awardTitle } from './Awards';
import { Modal } from './Modal';
import { roleArt } from './RoleCard';
import { SegmentedTabs } from './SegmentedTabs';
import { Icon } from './ui';
import { useAccount } from '../account/account';

/** Scores belong to accounts, so here it is the username alone. Games from before accounts only have nicknames. */
const accountName = ({ name, username }: { name: string; username?: string | null }) => username || name;

type Ranked = StatsView['leaderboard'][number];

const gamesText = (games: number, lang: Language) => (games === 1 ? pick(lang, '1 game', '1 เกม') : pick(lang, `${games} games`, `${games} เกม`));
const winsText = (wins: number, lang: Language) => pick(lang, `${wins} ${wins === 1 ? 'win' : 'wins'}`, `ชนะ ${wins}`);
const winRate = ({ wins, games }: Ranked) => `${Math.round((wins / games) * 100)}%`;

/**
 * The best three, each with the role they get most. After 21st.dev "Leaderboard Podium"
 * by @trophyso (id 13057).
 */
function Podium({ people, isYou, lang }: { people: Ranked[]; isYou: (person: Ranked) => boolean; lang: Language }) {
  return (
    <ol className="podium">
      {people.map((person, index) => {
        const art = roleArt(person.topRole, 'small');
        return (
          <li key={accountName(person)} className="podium-place" data-rank={index + 1} data-you={isYou(person) || undefined}>
            <span className="podium-face" aria-hidden="true">
              {art ? <img src={art} alt="" decoding="async" /> : initials(accountName(person))}
              {index === 0 && <Icon name="crown" size={20} />}
            </span>
            <strong className="podium-name">
              {accountName(person)}
              {isYou(person) && <span className="sr-only"> ({pick(lang, 'You', 'คุณ')})</span>}
            </strong>
            {person.topRole && (
              <span className="podium-role muted">
                <span className="sr-only">{pick(lang, 'mostly', 'ได้บ่อยสุด')} </span>
                {roleLabel(person.topRole, lang)}
              </span>
            )}
            <span className="podium-step">
              <span className="podium-rank" aria-hidden="true">
                {index + 1}
              </span>
              <strong>{winsText(person.wins, lang)}</strong>
              <span className="podium-games">
                {gamesText(person.games, lang)} · {winRate(person)}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Leaderboard({ stats, lang }: { stats: StatsView; lang: Language }) {
  const { account } = useAccount();
  const isYou = (person: Ranked) => account !== null && person.username === account?.username;
  // With fewer there would be an empty step.
  const onPodium = stats.leaderboard.length >= 3 ? 3 : 0;
  return (
    <>
      {onPodium > 0 && <Podium people={stats.leaderboard.slice(0, onPodium)} isYou={isYou} lang={lang} />}
      <ol className="stats-list" start={onPodium + 1}>
        {stats.leaderboard.slice(onPodium).map((person, index) => (
          <li key={accountName(person)} className="stats-row" data-you={isYou(person) || undefined}>
            <span className="seat">{onPodium + index + 1}</span>
            <span className="stats-copy">
              <strong>
                {accountName(person)}
                {isYou(person) && <span className="pill stats-you">{pick(lang, 'You', 'คุณ')}</span>}
              </strong>
              <span className="small muted">
                {gamesText(person.games, lang)}
                {person.topRole && ` · ${pick(lang, 'mostly', 'ได้บ่อยสุด')} ${roleLabel(person.topRole, lang)}`}
                {person.awards > 0 &&
                  ` · ${pick(lang, `${person.awards} ${person.awards === 1 ? 'award' : 'awards'}`, `${person.awards} รางวัล`)}`}
              </span>
            </span>
            <span className="stats-wins">
              <strong>{winsText(person.wins, lang)}</strong>
              <span className="small muted">{winRate(person)}</span>
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

function PastGameItem({ game, lang, onDelete }: { game: PastGame; lang: Language; onDelete?: () => void }) {
  const [asking, setAsking] = useState(false);
  const nameOf = (nickname: string) => accountName(game.players.find(({ name }) => name === nickname) ?? { name: nickname });
  const date = new Date(game.endedAt).toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
  return (
    <li>
      <details className="past-game">
        <summary>
          <span className="stats-copy">
            <strong>{winnerLabel(game.winner, lang)}</strong>
            <span className="small muted">
              {date} · {pick(lang, `${game.players.length} players`, `${game.players.length} คน`)} ·{' '}
              {pick(lang, `${game.rounds} ${game.rounds === 1 ? 'round' : 'rounds'}`, `${game.rounds} รอบ`)}
            </span>
          </span>
          <Icon name="chevron-down" size={16} />
        </summary>
        <ul className="past-game-players">
          {game.players.map((player) => (
            <li key={player.name}>
              <span>{accountName(player)}</span>
              <span className="muted">{roleLabel(player.roleKey, lang)}</span>
              {player.won && <span className="pill pill-ok">{pick(lang, 'Won', 'ชนะ')}</span>}
            </li>
          ))}
        </ul>
        {game.awards.length > 0 && (
          <p className="small muted">
            {game.awards.map((award) => `${awardTitle(award.key, lang)}: ${award.names.map(nameOf).join(', ')}`).join(' · ')}
          </p>
        )}
        {onDelete && (
          <button
            type="button"
            className={asking ? 'btn btn-sm btn-danger' : 'btn btn-sm btn-ghost'}
            onClick={() => (asking ? onDelete() : setAsking(true))}
          >
            <Icon name="trash" size={14} />
            {asking ? pick(lang, 'Delete for good?', 'ลบถาวรเลยไหม?') : pick(lang, 'Delete this game', 'ลบเกมนี้')}
          </button>
        )}
      </details>
    </li>
  );
}

/** The group's leaderboard and past games, opened from a button. */
export function StatsButton({
  auth,
  lang,
  canDelete = false,
  className = 'btn'
}: {
  /** Null for the moderator outside of a room. */
  auth: SocketAuth | null;
  lang: Language;
  canDelete?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'leaderboard' | 'games'>('leaderboard');
  const [stats, setStats] = useState<StatsView | null>(null);
  const [failed, setFailed] = useState(false);
  const title = pick(lang, 'Leaderboard', 'ตารางคะแนน');
  // The caller builds this object anew on every update of the room.
  const authKey = JSON.stringify(auth);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setStats(await fetchStats(JSON.parse(authKey) as SocketAuth | null));
    } catch {
      setFailed(true);
    }
  }, [authKey]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const remove = async (id: string) => {
    try {
      await deletePastGame(id);
    } catch {
      /* the reload below shows what is really there */
    }
    await load();
  };

  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon name="trophy" size={16} />
        {title}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description={
          stats?.byAccount
            ? pick(lang, 'Every finished game counts for your account, whatever your nickname.', 'ทุกเกมที่เล่นจบนับให้บัญชีของคุณ ไม่ว่าจะใช้ชื่อเล่นอะไร')
            : pick(
                lang,
                'Every finished game counts. Use the same name each time to keep your score.',
                'นับทุกเกมที่เล่นจบ ใช้ชื่อเดิมทุกครั้งเพื่อสะสมคะแนน'
              )
        }
        closeLabel={pick(lang, 'Close', 'ปิด')}
        maxWidth={560}
        className="stats-dialog"
      >
        <SegmentedTabs
          items={[
            { value: 'leaderboard', label: pick(lang, 'Players', 'ผู้เล่น') },
            { value: 'games', label: pick(lang, 'Past games', 'เกมที่ผ่านมา') }
          ]}
          value={tab}
          onChange={setTab}
          label={title}
          idPrefix="stats"
        />
        <div className="stats-body" aria-live="polite">
          {failed ? (
            <div className="empty">
              <p>{pick(lang, 'Could not load the leaderboard.', 'โหลดตารางคะแนนไม่สำเร็จ')}</p>
              <button type="button" className="btn btn-sm" onClick={() => void load()}>
                {pick(lang, 'Try again', 'ลองอีกครั้ง')}
              </button>
            </div>
          ) : !stats ? (
            <div className="skeleton">
              <div className="sk-line" />
              <div className="sk-line" />
              <div className="sk-line sk-short" />
            </div>
          ) : stats.totalGames === 0 ? (
            <div className="empty">
              <p>{pick(lang, 'No finished games yet. Play one and it shows up here.', 'ยังไม่มีเกมที่เล่นจบ เล่นจบแล้วจะแสดงที่นี่')}</p>
            </div>
          ) : tab === 'leaderboard' && stats.leaderboard.length === 0 ? (
            <div className="empty">
              <p>
                {pick(
                  lang,
                  'A fresh start: nobody has finished a game with an account yet. Older games are under Past games.',
                  'เริ่มนับใหม่: ยังไม่มีใครเล่นจบด้วยบัญชี เกมเก่าอยู่ในแท็บเกมที่ผ่านมา'
                )}
              </p>
            </div>
          ) : tab === 'leaderboard' ? (
            <Leaderboard stats={stats} lang={lang} />
          ) : (
            <ul className="stats-list">
              {stats.games.map((game) => (
                <PastGameItem key={game.id} game={game} lang={lang} onDelete={canDelete ? () => void remove(game.id) : undefined} />
              ))}
            </ul>
          )}
        </div>
      </Modal>
    </>
  );
}
