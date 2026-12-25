# Moonlit Village — captured playtest flow

- Captured: 2026-12-24 10:21:21 UTC
- App: http://127.0.0.1:3000 (live preview server)
- Swarm: 10 simulated participants — 1 moderator + 9 players — each running as its own process against the real HTTP + Socket.IO API
- Room: `698272`
- Outcome: **wolf wins** after round 5 — The Werewolves equal or outnumber the village.

## Players and roles

| Seat | Player | Role | Fate |
| --- | --- | --- | --- |
| 1 | Gale | Villager | alive |
| 2 | Hana | Werewolf | dead |
| 3 | Ivo | Villager | dead |
| 4 | Ada | Villager | dead |
| 5 | Bram | Seer | dead |
| 6 | Dax | Villager | dead |
| 7 | Cora | Villager | dead |
| 8 | Finn | Witch | dead |
| 9 | Elin | Werewolf | alive |

## Captured screens

### 01. The join page on a phone, before entering a room code

![The join page on a phone, before entering a room code](out/flow/01-join-page.png)

_10:19:16 UTC — out/flow/01-join-page.png_

### 02. Moderator lobby with all 9 players seated

![Moderator lobby with all 9 players seated](out/flow/02-host-lobby.png)

_10:19:18 UTC — out/flow/02-host-lobby.png_

### 03. Ada's phone waiting in the lobby

![Ada's phone waiting in the lobby](out/flow/03-player-lobby.png)

_10:19:20 UTC — out/flow/03-player-lobby.png_

### 04. Bram's phone: the secret role card, face down

![Bram's phone: the secret role card, face down](out/flow/04-player-role-secret.png)

_10:19:25 UTC — out/flow/04-player-role-secret.png_

### 05. Bram flips the card and sees the Seer role

![Bram flips the card and sees the Seer role](out/flow/05-player-role-revealed.png)

_10:19:27 UTC — out/flow/05-player-role-revealed.png_

### 06. Moderator console during the Werewolves step, round 1

![Moderator console during the Werewolves step, round 1](out/flow/06-host-night-pack.png)

_10:19:31 UTC — out/flow/06-host-night-pack.png_

### 07. Moderator console during the Seer step, round 1

![Moderator console during the Seer step, round 1](out/flow/07-host-night-seer.png)

_10:19:33 UTC — out/flow/07-host-night-seer.png_

### 08. Seer's phone: choosing someone to inspect, round 1

![Seer's phone: choosing someone to inspect, round 1](out/flow/08-player-seer-prompt.png)

_10:19:34 UTC — out/flow/08-player-seer-prompt.png_

### 09. Moderator console after the Seer's choice is recorded, round 1

![Moderator console after the Seer's choice is recorded, round 1](out/flow/09-host-night-seer-result.png)

_10:19:36 UTC — out/flow/09-host-night-seer-result.png_

### 10. Seer's phone showing the inspection result, round 1

![Seer's phone showing the inspection result, round 1](out/flow/10-player-seer-result.png)

_10:19:37 UTC — out/flow/10-player-seer-result.png_

### 11. Dawn review, round 1: the night resolves (nobody died)

![Dawn review, round 1: the night resolves (nobody died)](out/flow/11-host-dawn-review-r1.png)

_10:19:38 UTC — out/flow/11-host-dawn-review-r1.png_

### 12. Player phone at dawn, round 1

![Player phone at dawn, round 1](out/flow/12-player-dawn-r1.png)

_10:19:39 UTC — out/flow/12-player-dawn-r1.png_

### 13. Day 1 opens on the moderator console with nominations closed

![Day 1 opens on the moderator console with nominations closed](out/flow/13-host-day-r1.png)

_10:19:41 UTC — out/flow/13-host-day-r1.png_

### 14. Player phone during day 1

![Player phone during day 1](out/flow/14-player-day-r1.png)

_10:19:42 UTC — out/flow/14-player-day-r1.png_

### 15. Day 1 nomination: Gale names Hana

![Day 1 nomination: Gale names Hana](out/flow/15-host-nomination-r1.png)

_10:19:44 UTC — out/flow/15-host-nomination-r1.png_

### 16. Player phone during the nomination of Hana

![Player phone during the nomination of Hana](out/flow/16-player-nomination-r1.png)

_10:19:45 UTC — out/flow/16-player-nomination-r1.png_

### 17. Voting opens in round 1 — the live vote ledger starts filling

![Voting opens in round 1 — the live vote ledger starts filling](out/flow/17-host-voting-r1.png)

_10:19:46 UTC — out/flow/17-host-voting-r1.png_

### 18. Player phone at voting time in round 1

![Player phone at voting time in round 1](out/flow/18-player-voting-r1.png)

_10:19:47 UTC — out/flow/18-player-voting-r1.png_

### 19. Vote ledger filling up, round 1

![Vote ledger filling up, round 1](out/flow/19-host-vote-tally-r1.png)

_10:19:48 UTC — out/flow/19-host-vote-tally-r1.png_

### 20. Moderator console during the Werewolves step, round 2

![Moderator console during the Werewolves step, round 2](out/flow/20-host-night-pack-r2.png)

_10:19:52 UTC — out/flow/20-host-night-pack-r2.png_

### 21. Player phone while the village sleeps, round 2

![Player phone while the village sleeps, round 2](out/flow/21-player-night-wait-r2.png)

_10:19:53 UTC — out/flow/21-player-night-wait-r2.png_

### 22. Moderator console during the Witch step, round 2

![Moderator console during the Witch step, round 2](out/flow/22-host-night-witch-r2.png)

_10:19:54 UTC — out/flow/22-host-night-witch-r2.png_

### 23. Moderator console during the Seer step, round 2

![Moderator console during the Seer step, round 2](out/flow/23-host-night-seer-r2.png)

_10:19:59 UTC — out/flow/23-host-night-seer-r2.png_

### 24. Seer's phone: choosing someone to inspect, round 2

![Seer's phone: choosing someone to inspect, round 2](out/flow/24-player-seer-prompt-r2.png)

_10:20:00 UTC — out/flow/24-player-seer-prompt-r2.png_

### 25. Moderator console after the Seer's choice is recorded, round 2

![Moderator console after the Seer's choice is recorded, round 2](out/flow/25-host-night-seer-result-r2.png)

_10:20:02 UTC — out/flow/25-host-night-seer-result-r2.png_

### 26. Seer's phone showing the inspection result, round 2

![Seer's phone showing the inspection result, round 2](out/flow/26-player-seer-result-r2.png)

_10:20:03 UTC — out/flow/26-player-seer-result-r2.png_

### 27. Dawn review, round 2: the night resolves (Hana died)

![Dawn review, round 2: the night resolves (Hana died)](out/flow/27-host-dawn-review-r2.png)

_10:20:04 UTC — out/flow/27-host-dawn-review-r2.png_

### 28. Player phone at dawn, round 2

![Player phone at dawn, round 2](out/flow/28-player-dawn-r2.png)

_10:20:06 UTC — out/flow/28-player-dawn-r2.png_

### 29. Day 2 opens on the moderator console with nominations closed

![Day 2 opens on the moderator console with nominations closed](out/flow/29-host-day-r2.png)

_10:20:08 UTC — out/flow/29-host-day-r2.png_

### 30. Player phone during day 2

![Player phone during day 2](out/flow/30-player-day-r2.png)

_10:20:09 UTC — out/flow/30-player-day-r2.png_

### 31. Day 2 nomination: Gale names Ivo

![Day 2 nomination: Gale names Ivo](out/flow/31-host-nomination-r2.png)

_10:20:11 UTC — out/flow/31-host-nomination-r2.png_

### 32. Player phone during the nomination of Ivo

![Player phone during the nomination of Ivo](out/flow/32-player-nomination-r2.png)

_10:20:12 UTC — out/flow/32-player-nomination-r2.png_

### 33. Voting opens in round 2 — the live vote ledger starts filling

![Voting opens in round 2 — the live vote ledger starts filling](out/flow/33-host-voting-r2.png)

_10:20:13 UTC — out/flow/33-host-voting-r2.png_

### 34. Player phone at voting time in round 2

![Player phone at voting time in round 2](out/flow/34-player-voting-r2.png)

_10:20:14 UTC — out/flow/34-player-voting-r2.png_

### 35. Vote ledger filling up, round 2

![Vote ledger filling up, round 2](out/flow/35-host-vote-tally-r2.png)

_10:20:16 UTC — out/flow/35-host-vote-tally-r2.png_

### 36. Moderator console during the Werewolves step, round 3

![Moderator console during the Werewolves step, round 3](out/flow/36-host-night-pack-r3.png)

_10:20:19 UTC — out/flow/36-host-night-pack-r3.png_

### 37. Player phone while the village sleeps, round 3

![Player phone while the village sleeps, round 3](out/flow/37-player-night-wait-r3.png)

_10:20:20 UTC — out/flow/37-player-night-wait-r3.png_

### 38. Moderator console during the Witch step, round 3

![Moderator console during the Witch step, round 3](out/flow/38-host-night-witch-r3.png)

_10:20:21 UTC — out/flow/38-host-night-witch-r3.png_

### 39. Moderator console during the Seer step, round 3

![Moderator console during the Seer step, round 3](out/flow/39-host-night-seer-r3.png)

_10:20:26 UTC — out/flow/39-host-night-seer-r3.png_

### 40. Seer's phone: choosing someone to inspect, round 3

![Seer's phone: choosing someone to inspect, round 3](out/flow/40-player-seer-prompt-r3.png)

_10:20:27 UTC — out/flow/40-player-seer-prompt-r3.png_

### 41. Moderator console after the Seer's choice is recorded, round 3

![Moderator console after the Seer's choice is recorded, round 3](out/flow/41-host-night-seer-result-r3.png)

_10:20:29 UTC — out/flow/41-host-night-seer-result-r3.png_

### 42. Seer's phone showing the inspection result, round 3

![Seer's phone showing the inspection result, round 3](out/flow/42-player-seer-result-r3.png)

_10:20:30 UTC — out/flow/42-player-seer-result-r3.png_

### 43. Dawn review, round 3: the night resolves (Hana, Ivo died)

![Dawn review, round 3: the night resolves (Hana, Ivo died)](out/flow/43-host-dawn-review-r3.png)

_10:20:31 UTC — out/flow/43-host-dawn-review-r3.png_

### 44. Player phone at dawn, round 3

![Player phone at dawn, round 3](out/flow/44-player-dawn-r3.png)

_10:20:32 UTC — out/flow/44-player-dawn-r3.png_

### 45. Day 3 opens on the moderator console with nominations closed

![Day 3 opens on the moderator console with nominations closed](out/flow/45-host-day-r3.png)

_10:20:34 UTC — out/flow/45-host-day-r3.png_

### 46. Player phone during day 3

![Player phone during day 3](out/flow/46-player-day-r3.png)

_10:20:35 UTC — out/flow/46-player-day-r3.png_

### 47. Day 3 nomination: Gale names Bram

![Day 3 nomination: Gale names Bram](out/flow/47-host-nomination-r3.png)

_10:20:37 UTC — out/flow/47-host-nomination-r3.png_

### 48. Player phone during the nomination of Bram

![Player phone during the nomination of Bram](out/flow/48-player-nomination-r3.png)

_10:20:38 UTC — out/flow/48-player-nomination-r3.png_

### 49. Voting opens in round 3 — the live vote ledger starts filling

![Voting opens in round 3 — the live vote ledger starts filling](out/flow/49-host-voting-r3.png)

_10:20:40 UTC — out/flow/49-host-voting-r3.png_

### 50. Player phone at voting time in round 3

![Player phone at voting time in round 3](out/flow/50-player-voting-r3.png)

_10:20:41 UTC — out/flow/50-player-voting-r3.png_

### 51. Vote ledger filling up, round 3

![Vote ledger filling up, round 3](out/flow/51-host-vote-tally-r3.png)

_10:20:42 UTC — out/flow/51-host-vote-tally-r3.png_

### 52. Moderator console during the Werewolves step, round 4

![Moderator console during the Werewolves step, round 4](out/flow/52-host-night-pack-r4.png)

_10:20:46 UTC — out/flow/52-host-night-pack-r4.png_

### 53. Player phone while the village sleeps, round 4

![Player phone while the village sleeps, round 4](out/flow/53-player-night-wait-r4.png)

_10:20:47 UTC — out/flow/53-player-night-wait-r4.png_

### 54. Moderator console during the Witch step, round 4

![Moderator console during the Witch step, round 4](out/flow/54-host-night-witch-r4.png)

_10:20:48 UTC — out/flow/54-host-night-witch-r4.png_

### 55. Dawn review, round 4: the night resolves (Hana, Ivo, Ada, Bram died)

![Dawn review, round 4: the night resolves (Hana, Ivo, Ada, Bram died)](out/flow/55-host-dawn-review-r4.png)

_10:20:52 UTC — out/flow/55-host-dawn-review-r4.png_

### 56. Player phone at dawn, round 4

![Player phone at dawn, round 4](out/flow/56-player-dawn-r4.png)

_10:20:53 UTC — out/flow/56-player-dawn-r4.png_

### 57. Day 4 opens on the moderator console with nominations closed

![Day 4 opens on the moderator console with nominations closed](out/flow/57-host-day-r4.png)

_10:20:56 UTC — out/flow/57-host-day-r4.png_

### 58. Player phone during day 4

![Player phone during day 4](out/flow/58-player-day-r4.png)

_10:20:57 UTC — out/flow/58-player-day-r4.png_

### 59. Day 4 nomination: Gale names Cora

![Day 4 nomination: Gale names Cora](out/flow/59-host-nomination-r4.png)

_10:20:59 UTC — out/flow/59-host-nomination-r4.png_

### 60. Player phone during the nomination of Cora

![Player phone during the nomination of Cora](out/flow/60-player-nomination-r4.png)

_10:21:00 UTC — out/flow/60-player-nomination-r4.png_

### 61. Voting opens in round 4 — the live vote ledger starts filling

![Voting opens in round 4 — the live vote ledger starts filling](out/flow/61-host-voting-r4.png)

_10:21:01 UTC — out/flow/61-host-voting-r4.png_

### 62. Player phone at voting time in round 4

![Player phone at voting time in round 4](out/flow/62-player-voting-r4.png)

_10:21:02 UTC — out/flow/62-player-voting-r4.png_

### 63. Vote ledger filling up, round 4

![Vote ledger filling up, round 4](out/flow/63-host-vote-tally-r4.png)

_10:21:03 UTC — out/flow/63-host-vote-tally-r4.png_

### 64. Moderator console during the Werewolves step, round 5

![Moderator console during the Werewolves step, round 5](out/flow/64-host-night-pack-r5.png)

_10:21:07 UTC — out/flow/64-host-night-pack-r5.png_

### 65. Player phone while the village sleeps, round 5

![Player phone while the village sleeps, round 5](out/flow/65-player-night-wait-r5.png)

_10:21:08 UTC — out/flow/65-player-night-wait-r5.png_

### 66. Moderator console during the Witch step, round 5

![Moderator console during the Witch step, round 5](out/flow/66-host-night-witch-r5.png)

_10:21:09 UTC — out/flow/66-host-night-witch-r5.png_

### 67. Dawn review, round 5: the night resolves (Hana, Ivo, Ada, Bram, Dax, Cora died)

![Dawn review, round 5: the night resolves (Hana, Ivo, Ada, Bram, Dax, Cora died)](out/flow/67-host-dawn-review-r5.png)

_10:21:14 UTC — out/flow/67-host-dawn-review-r5.png_

### 68. Player phone at dawn, round 5

![Player phone at dawn, round 5](out/flow/68-player-dawn-r5.png)

_10:21:15 UTC — out/flow/68-player-dawn-r5.png_

### 69. Game over on the moderator console — wolf wins (The Werewolves equal or outnumber the village.)

![Game over on the moderator console — wolf wins (The Werewolves equal or outnumber the village.)](out/flow/69-host-results.png)

_10:21:18 UTC — out/flow/69-host-results.png_

### 70. Player phone showing the final result — wolf wins

![Player phone showing the final result — wolf wins](out/flow/70-player-results.png)

_10:21:20 UTC — out/flow/70-player-results.png_

## What happened, step by step

- **10:19:13** — phase: LOBBY, 0 alive
- **10:19:23** — phase: DEALING (round 1), 9 alive
- **10:19:27** — phase: NIGHT (round 1), 9 alive
  - night step: Werewolves (2 actors)
  - player-8-Hana: night action {"choice":"identify"}
  - player-5-Elin: night action {"choice":"identify"}
  - night step: Seer (1 actor)
  - player-2-Bram: night action {"targetId":"4d13cb4d-f403-4791-b865-616f8a799762"}
- **10:19:37** — phase: DAWN_REVIEW (round 1), 9 alive
- **10:19:40** — phase: DAY (round 1), 9 alive
  - player-7-Gale: nominated 679389b0-7d6a-4bb8-96e8-176140053a3c
- **10:19:45** — phase: VOTING (round 1), 9 alive
  - player-9-Ivo: seconded the nomination
  - player-7-Gale: voted die
  - player-8-Hana: voted die
  - player-1-Ada: voted die
  - player-6-Finn: voted die
  - player-9-Ivo: voted die
  - player-2-Bram: voted die
  - player-3-Cora: voted die
  - player-4-Dax: voted die
- **10:19:48** — phase: NIGHT (round 2), 8 alive
  - night step: Werewolves (1 actor)
  - player-5-Elin: voted live
  - player-5-Elin: night action {"targetId":"4d13cb4d-f403-4791-b865-616f8a799762"}
  - night step: Witch (1 actor)
  - player-6-Finn: night action {"choice":"heal","targetId":"4d13cb4d-f403-4791-b865-616f8a799762"}
  - night step: Seer (1 actor)
  - player-2-Bram: night action {"targetId":"e073aa6b-b334-47d2-a546-4e3d58327b11"}
- **10:20:03** — phase: DAWN_REVIEW (round 2), 8 alive
- **10:20:06** — phase: DAY (round 2), 8 alive
  - player-7-Gale: nominated e073aa6b-b334-47d2-a546-4e3d58327b11
- **10:20:11** — phase: VOTING (round 2), 8 alive
  - player-1-Ada: seconded the nomination
  - player-9-Ivo: voted die
  - player-7-Gale: voted die
  - player-2-Bram: voted die
  - player-1-Ada: voted die
  - player-3-Cora: voted die
  - player-4-Dax: voted die
  - player-6-Finn: voted die
- **10:20:15** — phase: NIGHT (round 3), 7 alive
  - night step: Werewolves (1 actor)
  - player-5-Elin: voted die
  - player-5-Elin: night action {"targetId":"33ff306e-5ca4-48fe-9a03-4c5a1889129c"}
  - night step: Witch (1 actor)
  - player-6-Finn: night action {"choice":"skip"}
  - night step: Seer (1 actor)
  - player-2-Bram: night action {"targetId":"33ff306e-5ca4-48fe-9a03-4c5a1889129c"}
- **10:20:30** — phase: DAWN_REVIEW (round 3), 7 alive
- **10:20:33** — phase: DAY (round 3), 6 alive
  - player-7-Gale: nominated 09f2cf9e-3e2a-461c-a31c-668536ae7a01
- **10:20:38** — phase: VOTING (round 3), 6 alive
  - player-4-Dax: seconded the nomination
  - player-7-Gale: voted die
  - player-2-Bram: voted die
  - player-4-Dax: voted die
  - player-6-Finn: voted die
  - player-3-Cora: voted die
- **10:20:41** — phase: NIGHT (round 4), 5 alive
  - night step: Werewolves (1 actor)
  - player-5-Elin: voted die
  - player-5-Elin: night action {"targetId":"015d4224-3041-492d-afd6-8fcfaaca1050"}
  - night step: Witch (1 actor)
  - player-6-Finn: night action {"choice":"skip"}
- **10:20:52** — phase: DAWN_REVIEW (round 4), 5 alive
- **10:20:55** — phase: DAY (round 4), 4 alive
  - player-7-Gale: nominated b3d7147c-b74b-4061-b104-2083937add07
- **10:20:59** — phase: VOTING (round 4), 4 alive
  - player-6-Finn: seconded the nomination
  - player-6-Finn: voted die
  - player-7-Gale: voted die
  - player-3-Cora: voted die
- **10:21:03** — phase: NIGHT (round 5), 3 alive
  - night step: Werewolves (1 actor)
  - player-5-Elin: voted die
  - player-5-Elin: night action {"targetId":"24bb6fa2-1188-4ffe-802f-d41370940feb"}
  - night step: Witch (1 actor)
  - player-6-Finn: night action {"choice":"skip"}
- **10:21:13** — phase: DAWN_REVIEW (round 5), 3 alive
- **10:21:16** — phase: ENDED (round 5), 2 alive
- **10:21:16** — game ended: wolf wins (The Werewolves equal or outnumber the village.)
- **10:21:16** — game ended: wolf wins (The Werewolves equal or outnumber the village.)
- **10:21:16** — game ended: wolf wins (The Werewolves equal or outnumber the village.)
- **10:21:16** — game ended: wolf wins (The Werewolves equal or outnumber the village.)
- **10:21:16** — game ended: wolf wins (The Werewolves equal or outnumber the village.)
- **10:21:16** — game ended: wolf wins (The Werewolves equal or outnumber the village.)
- **10:21:16** — game ended: wolf wins (The Werewolves equal or outnumber the village.)
- **10:21:16** — game ended: wolf wins (The Werewolves equal or outnumber the village.)
- **10:21:16** — game ended: wolf wins (The Werewolves equal or outnumber the village.)
- **10:21:16** — game ended: wolf wins (The Werewolves equal or outnumber the village.)

## Participant check

| Process | Exit |
| --- | --- |
| moderator | ok |
| player-1-Ada | ok |
| player-2-Bram | ok |
| player-3-Cora | ok |
| player-4-Dax | ok |
| player-5-Elin | ok |
| player-6-Finn | ok |
| player-7-Gale | ok |
| player-8-Hana | ok |
| player-9-Ivo | ok |
| recorder | ok |

### Action summary

- `moderator`: 18 accepted actions, 0 rejected
- `player-7-Gale`: 9 accepted actions, 0 rejected
- `player-8-Hana`: 3 accepted actions, 0 rejected
- `player-9-Ivo`: 4 accepted actions, 0 rejected
- `player-1-Ada`: 4 accepted actions, 0 rejected
- `player-2-Bram`: 7 accepted actions, 0 rejected
- `player-4-Dax`: 5 accepted actions, 0 rejected
- `player-3-Cora`: 5 accepted actions, 0 rejected
- `player-6-Finn`: 10 accepted actions, 0 rejected
- `player-5-Elin`: 10 accepted actions, 0 rejected

_No rejected actions, agent errors or browser console errors were recorded during the run._
