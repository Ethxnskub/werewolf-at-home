import { choiceOf, isVampire, isWolf, nearestLivingNeighbors, playerById, roleName, sideOf } from '../helpers.js';
import type { GamePlayer, GameState, NightResult, NightState, StepKind } from '../types.js';

type Inspection = NightResult['inspected'][number];
type Answer = Pick<Inspection, 'resultEn' | 'resultTh' | 'tone'>;

/** To the Seer. Lycans, Vampires and a Cursed who has turned count too. */
function looksLikeWolf(player: GamePlayer): boolean {
  return isWolf(player.role) || player.role === 'lycan' || Boolean(player.flags.cursedConverted) || isVampire(player.role);
}

function yesNo(yes: boolean, text: { yes: [en: string, th: string]; no: [en: string, th: string] }, warns = true): Answer {
  const [resultEn, resultTh] = yes ? text.yes : text.no;
  return { resultEn, resultTh, tone: !warns ? 'neutral' : yes ? 'danger' : 'safe' };
}

/** What each role learns about the player they looked at. */
const LOOKS: Partial<Record<StepKind, (state: GameState, target: GamePlayer) => Answer>> = {
  seer: (_state, target) =>
    yesNo(looksLikeWolf(target), {
      yes: ['Werewolf', 'เป็นมนุษย์หมาป่า'],
      no: ['Not a Werewolf', 'ไม่ใช่มนุษย์หมาป่า'],
    }),
  mystic_seer: (_state, { role }) => ({
    resultEn: roleName(role, 'en'),
    resultTh: roleName(role, 'th'),
    tone: isWolf(role) ? 'danger' : 'safe',
  }),
  aura_seer: (_state, { role }) =>
    yesNo(
      role !== 'villager' && !isWolf(role),
      {
        yes: ['Special role', 'บทบาทพิเศษ'],
        no: ['Plain Villager or Werewolf', 'ชาวบ้านธรรมดาหรือมนุษย์หมาป่า'],
      },
      false,
    ),
  sorcerer: (_state, { role }) =>
    yesNo(
      role === 'seer' || role === 'mystic_seer',
      {
        yes: ['Seer or Mystic Seer', 'เทพพยากรณ์หรือเทพผู้รู้แจ้ง'],
        no: ['Not the Seer or Mystic Seer', 'ไม่ใช่เทพพยากรณ์หรือเทพผู้รู้แจ้ง'],
      },
      false,
    ),
  pi: (state, target) => {
    const nearby = [target.id, ...nearestLivingNeighbors(state, target.id)].map((id) => playerById(state, id)!);
    return yesNo(
      nearby.some(({ role }) => isWolf(role) || isVampire(role)),
      {
        yes: ['Werewolf or Vampire nearby', 'มีมนุษย์หมาป่าหรือแวมไพร์อยู่ใกล้ ๆ'],
        no: ['No Werewolf or Vampire nearby', 'ไม่มีมนุษย์หมาป่าหรือแวมไพร์อยู่ใกล้ ๆ'],
      },
    );
  },
};

/** What tonight's seers and detectives learn from the choices made so far. */
export function inspectNight(state: GameState, night: NightState): Inspection[] {
  return night.steps.flatMap((step): Inspection[] => {
    const actorId = step.actorIds[0];
    const action = actorId ? choiceOf(night, step, actorId) : undefined;
    if (!actorId || !playerById(state, actorId)) return [];
    if (!action || action.choice === 'skip' || action.choice === 'identify') return [];
    if (step.kind === 'mentalist') {
      const [a, b] = (action.targetIds ?? []).map((id) => playerById(state, id));
      if (!a || !b) return [];
      const text = {
        yes: ['Same team', 'อยู่ฝ่ายเดียวกัน'],
        no: ['Different teams', 'อยู่คนละฝ่าย'],
      } satisfies Parameters<typeof yesNo>[1];
      return [{ actorId, targetId: `${a.id},${b.id}`, ...yesNo(sideOf(a) === sideOf(b), text, false) }];
    }
    const target = playerById(state, action.targetId);
    const look = LOOKS[step.kind];
    return look && target ? [{ actorId, targetId: target.id, ...look(state, target) }] : [];
  });
}
