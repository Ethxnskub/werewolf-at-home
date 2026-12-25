# My workspace

Built with ML AI Code.

## Role rules

All 44 roles defined in `shared/roles.ts` and how the engine runs them.

| Role | Team | When it wakes | Rule |
| --- | --- | --- | --- |
| Villager | Village | No night action | You have no power. Watch, talk and vote. |
| Seer | Village | Later nights | Each night, learn whether one player is a Werewolf. |
| Apprentice Seer | Village | Special | You become the Seer when the Seer dies. |
| Aura Seer | Village | Later nights | Learn whether a player is something other than a plain Villager or Werewolf. |
| Bodyguard | Village | Later nights | Block one night death. You cannot protect yourself or the same player twice in a row. |
| Witch | Village | Later nights | One heal and one kill for the whole game. You see the pack's target. |
| Magician | Village | Later nights | Your own one-use heal and one-use kill. |
| Hunter | Village | On death | When you die, you may shoot one player. |
| Mayor | Village | Day vote | Your vote counts twice. |
| Prince | Village | Special | You survive your first vote-out. |
| Lycan | Village | No night action | The Seer reads you as a Werewolf. |
| Cupid | Village | Night 1 | Link two lovers. If one dies, both die. |
| Mason | Village | Night 1 | Masons see each other on the first night. |
| Priest | Village | Once | Block the next death of one other player. |
| P.I. | Village | Once | Learn whether a player or either living neighbour is a Werewolf or Vampire. |
| Tough Guy | Village | No night action | A pack attack kills you one night later. |
| Diseased | Village | On death | If the pack kills you, they cannot kill the next night. |
| Spellcaster | Village | Later nights | Silence one player for the next day. Never the same player twice. |
| Old Hag | Village | Later nights | Send one other player away for a day. |
| Troublemaker | Village | Once | Cause two eliminations the next day. |
| Martyr | Village | Special | Once, at a vote-out, you may die in place of the chosen player. |
| Old Man | Village | Special | You die on the night after the number of living Werewolves plus one. |
| Pacifist | Village | Day vote | You may only vote live. |
| Village Idiot | Village | Day vote | You may only vote die. |
| Ghost | Village | Special | You die on night one, then send one letter each night without names or initials. |
| Drunk | Village | Night 3 | You believe you are a Villager until night three, then gain a hidden role. |
| Doppelganger | Village | Night 1 | Pick a player. When they die, you take their role. |
| Werewolf | Werewolves | Later nights | With the pack, choose one non-pack victim each night. |
| Wolf Cub | Werewolves | Later nights | If you die, the pack attacks twice the next night. |
| Lone Wolf | Werewolves | Later nights | You win only as the last living Werewolf. |
| Teenage Werewolf | Werewolves | Later nights | You must say "werewolf" each day. The moderator judges you. |
| Minion | Werewolves | Night 1 | You see the pack. The pack does not see you. |
| Sorcerer | Werewolves | Later nights | Learn whether a player is the Seer or Mystic Seer. |
| Cursed | Village | Special | You stay with the village until attacked, then join the attackers instead of dying. |
| Tanner | Solo | No night action | You win by dying. |
| Hoodlum | Solo | Night 1 | Pick two players. You win if both are dead and you are alive at the end. |
| Cult Leader | Solo | Later nights | Add one player to the cult each night. Win when every living player is in it. |
| Vampire | Vampires | Later nights | With other Vampires, mark a victim. Pack attacks cannot kill Vampires. |
| Huntress | Village | Once | Kill one player at night. |
| Mad Bomber | Village | On death | The nearest living player on each side also dies. |
| Revealer | Village | Later nights | Point at one player. A Werewolf dies; otherwise you die. |
| Mystic Seer | Village | Later nights | Learn a player's exact current role. |
| Mentalist | Village | Later nights | Pick two players and learn whether they are on the same team. |
| Alpha Wolf | Werewolves | Later nights | Once, on the night after a Werewolf dies by day, turn the pack's target into a Werewolf. |

House rules where groups differ: the Teenage Werewolf dies when the moderator marks they did not say the word (`judgeTeenageWerewolf` in `server/game/engine.ts`). Day timers last 10 minutes (`DAY_DURATION_MS`).
