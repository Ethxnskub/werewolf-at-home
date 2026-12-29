# Moonlit Village — captured playtest flow

- Captured: 2026-12-25 16:51:09 UTC
- App: http://127.0.0.1:3000 (live preview server)
- Swarm: 10 simulated participants — 1 moderator + 9 players — each running as its own process against the real HTTP + Socket.IO API
- Room: `501608`
- Outcome: **village wins** after round 4 — Every Werewolf and Vampire is gone.

## Players and roles

| Seat | Player | Role | Fate |
| --- | --- | --- | --- |
| 1 | Dax | Villager | dead |
| 2 | Finn | Witch | dead |
| 3 | Elin | Villager | dead |
| 4 | Gale | Werewolf | dead |
| 5 | Ivo | Villager | dead |
| 6 | Hana | Seer | dead |
| 7 | Ada | Villager | alive |
| 8 | Bram | Werewolf | dead |
| 9 | Cora | Villager | alive |

## Captured screens

### 01. The join page on a phone, before entering a room code

![The join page on a phone, before entering a room code](out/flow/01-join-page.png)

_16:49:28 UTC — out/flow/01-join-page.png_

### 02. Moderator lobby with all 9 players seated

![Moderator lobby with all 9 players seated](out/flow/02-host-lobby.png)

_16:49:30 UTC — out/flow/02-host-lobby.png_

### 03. Ada's phone waiting in the lobby

![Ada's phone waiting in the lobby](out/flow/03-player-lobby.png)

_16:49:33 UTC — out/flow/03-player-lobby.png_

### 04. Hana's phone: the secret role card, face down

![Hana's phone: the secret role card, face down](out/flow/04-player-role-secret.png)

_16:49:36 UTC — out/flow/04-player-role-secret.png_

### 05. Hana flips the card and sees the Seer role

![Hana flips the card and sees the Seer role](out/flow/05-player-role-revealed.png)

_16:49:38 UTC — out/flow/05-player-role-revealed.png_

### 06. Moderator console during the Werewolves step, round 1

![Moderator console during the Werewolves step, round 1](out/flow/06-host-night-pack.png)

_16:49:42 UTC — out/flow/06-host-night-pack.png_

### 07. Moderator console during the Seer step, round 1

![Moderator console during the Seer step, round 1](out/flow/07-host-night-seer.png)

_16:49:44 UTC — out/flow/07-host-night-seer.png_

### 08. Seer's phone: choosing someone to inspect, round 1

![Seer's phone: choosing someone to inspect, round 1](out/flow/08-player-seer-prompt.png)

_16:49:46 UTC — out/flow/08-player-seer-prompt.png_

### 09. Moderator console after the Seer's choice is recorded, round 1

![Moderator console after the Seer's choice is recorded, round 1](out/flow/09-host-night-seer-result.png)

_16:49:47 UTC — out/flow/09-host-night-seer-result.png_

### 10. Seer's phone showing the inspection result, round 1

![Seer's phone showing the inspection result, round 1](out/flow/10-player-seer-result.png)

_16:49:48 UTC — out/flow/10-player-seer-result.png_

### 11. Dawn review, round 1: the night resolves (nobody died)

![Dawn review, round 1: the night resolves (nobody died)](out/flow/11-host-dawn-review-r1.png)

_16:49:50 UTC — out/flow/11-host-dawn-review-r1.png_

### 12. Player phone at dawn, round 1

![Player phone at dawn, round 1](out/flow/12-player-dawn-r1.png)

_16:49:51 UTC — out/flow/12-player-dawn-r1.png_

### 13. Day 1 opens on the moderator console with nominations closed

![Day 1 opens on the moderator console with nominations closed](out/flow/13-host-day-r1.png)

_16:49:53 UTC — out/flow/13-host-day-r1.png_

### 14. Player phone during day 1

![Player phone during day 1](out/flow/14-player-day-r1.png)

_16:49:54 UTC — out/flow/14-player-day-r1.png_

### 15. Day 1 nomination: Dax names Finn

![Day 1 nomination: Dax names Finn](out/flow/15-host-nomination-r1.png)

_16:49:56 UTC — out/flow/15-host-nomination-r1.png_

### 16. Player phone during the nomination of Finn

![Player phone during the nomination of Finn](out/flow/16-player-nomination-r1.png)

_16:49:58 UTC — out/flow/16-player-nomination-r1.png_

### 17. Voting opens in round 1 — the live vote ledger starts filling

![Voting opens in round 1 — the live vote ledger starts filling](out/flow/17-host-voting-r1.png)

_16:49:59 UTC — out/flow/17-host-voting-r1.png_

### 18. Player phone at voting time in round 1

![Player phone at voting time in round 1](out/flow/18-player-voting-r1.png)

_16:50:01 UTC — out/flow/18-player-voting-r1.png_

### 19. Vote ledger filling up, round 1

![Vote ledger filling up, round 1](out/flow/19-host-vote-tally-r1.png)

_16:50:02 UTC — out/flow/19-host-vote-tally-r1.png_

### 20. Moderator console during the Werewolves step, round 2

![Moderator console during the Werewolves step, round 2](out/flow/20-host-night-pack-r2.png)

_16:50:04 UTC — out/flow/20-host-night-pack-r2.png_

### 21. Player phone while the village sleeps, round 2

![Player phone while the village sleeps, round 2](out/flow/21-player-night-wait-r2.png)

_16:50:05 UTC — out/flow/21-player-night-wait-r2.png_

### 22. Moderator console during the Seer step, round 2

![Moderator console during the Seer step, round 2](out/flow/22-host-night-seer-r2.png)

_16:50:07 UTC — out/flow/22-host-night-seer-r2.png_

### 23. Seer's phone: choosing someone to inspect, round 2

![Seer's phone: choosing someone to inspect, round 2](out/flow/23-player-seer-prompt-r2.png)

_16:50:08 UTC — out/flow/23-player-seer-prompt-r2.png_

### 24. Moderator console after the Seer's choice is recorded, round 2

![Moderator console after the Seer's choice is recorded, round 2](out/flow/24-host-night-seer-result-r2.png)

_16:50:09 UTC — out/flow/24-host-night-seer-result-r2.png_

### 25. Seer's phone showing the inspection result, round 2

![Seer's phone showing the inspection result, round 2](out/flow/25-player-seer-result-r2.png)

_16:50:10 UTC — out/flow/25-player-seer-result-r2.png_

### 26. Dawn review, round 2: the night resolves (Finn died)

![Dawn review, round 2: the night resolves (Finn died)](out/flow/26-host-dawn-review-r2.png)

_16:50:11 UTC — out/flow/26-host-dawn-review-r2.png_

### 27. Player phone at dawn, round 2

![Player phone at dawn, round 2](out/flow/27-player-dawn-r2.png)

_16:50:13 UTC — out/flow/27-player-dawn-r2.png_

### 28. Day 2 opens on the moderator console with nominations closed

![Day 2 opens on the moderator console with nominations closed](out/flow/28-host-day-r2.png)

_16:50:14 UTC — out/flow/28-host-day-r2.png_

### 29. Player phone during day 2

![Player phone during day 2](out/flow/29-player-day-r2.png)

_16:50:16 UTC — out/flow/29-player-day-r2.png_

### 30. Day 2 nomination: Elin names Gale

![Day 2 nomination: Elin names Gale](out/flow/30-host-nomination-r2.png)

_16:50:18 UTC — out/flow/30-host-nomination-r2.png_

### 31. Player phone during the nomination of Gale

![Player phone during the nomination of Gale](out/flow/31-player-nomination-r2.png)

_16:50:19 UTC — out/flow/31-player-nomination-r2.png_

### 32. Voting opens in round 2 — the live vote ledger starts filling

![Voting opens in round 2 — the live vote ledger starts filling](out/flow/32-host-voting-r2.png)

_16:50:20 UTC — out/flow/32-host-voting-r2.png_

### 33. Player phone at voting time in round 2

![Player phone at voting time in round 2](out/flow/33-player-voting-r2.png)

_16:50:22 UTC — out/flow/33-player-voting-r2.png_

### 34. Vote ledger filling up, round 2

![Vote ledger filling up, round 2](out/flow/34-host-vote-tally-r2.png)

_16:50:23 UTC — out/flow/34-host-vote-tally-r2.png_

### 35. Moderator console during the Werewolves step, round 3

![Moderator console during the Werewolves step, round 3](out/flow/35-host-night-pack-r3.png)

_16:50:25 UTC — out/flow/35-host-night-pack-r3.png_

### 36. Player phone while the village sleeps, round 3

![Player phone while the village sleeps, round 3](out/flow/36-player-night-wait-r3.png)

_16:50:27 UTC — out/flow/36-player-night-wait-r3.png_

### 37. Moderator console during the Seer step, round 3

![Moderator console during the Seer step, round 3](out/flow/37-host-night-seer-r3.png)

_16:50:28 UTC — out/flow/37-host-night-seer-r3.png_

### 38. Seer's phone: choosing someone to inspect, round 3

![Seer's phone: choosing someone to inspect, round 3](out/flow/38-player-seer-prompt-r3.png)

_16:50:29 UTC — out/flow/38-player-seer-prompt-r3.png_

### 39. Moderator console after the Seer's choice is recorded, round 3

![Moderator console after the Seer's choice is recorded, round 3](out/flow/39-host-night-seer-result-r3.png)

_16:50:30 UTC — out/flow/39-host-night-seer-result-r3.png_

### 40. Seer's phone showing the inspection result, round 3

![Seer's phone showing the inspection result, round 3](out/flow/40-player-seer-result-r3.png)

_16:50:32 UTC — out/flow/40-player-seer-result-r3.png_

### 41. Dawn review, round 3: the night resolves (Dax, Finn, Gale died)

![Dawn review, round 3: the night resolves (Dax, Finn, Gale died)](out/flow/41-host-dawn-review-r3.png)

_16:50:33 UTC — out/flow/41-host-dawn-review-r3.png_

### 42. Player phone at dawn, round 3

![Player phone at dawn, round 3](out/flow/42-player-dawn-r3.png)

_16:50:34 UTC — out/flow/42-player-dawn-r3.png_

### 43. Day 3 opens on the moderator console with nominations closed

![Day 3 opens on the moderator console with nominations closed](out/flow/43-host-day-r3.png)

_16:50:36 UTC — out/flow/43-host-day-r3.png_

### 44. Player phone during day 3

![Player phone during day 3](out/flow/44-player-day-r3.png)

_16:50:38 UTC — out/flow/44-player-day-r3.png_

### 45. Day 3 nomination: Ivo names Hana

![Day 3 nomination: Ivo names Hana](out/flow/45-host-nomination-r3.png)

_16:50:40 UTC — out/flow/45-host-nomination-r3.png_

### 46. Player phone during the nomination of Hana

![Player phone during the nomination of Hana](out/flow/46-player-nomination-r3.png)

_16:50:41 UTC — out/flow/46-player-nomination-r3.png_

### 47. Voting opens in round 3 — the live vote ledger starts filling

![Voting opens in round 3 — the live vote ledger starts filling](out/flow/47-host-voting-r3.png)

_16:50:42 UTC — out/flow/47-host-voting-r3.png_

### 48. Player phone at voting time in round 3

![Player phone at voting time in round 3](out/flow/48-player-voting-r3.png)

_16:50:44 UTC — out/flow/48-player-voting-r3.png_

### 49. Vote ledger filling up, round 3

![Vote ledger filling up, round 3](out/flow/49-host-vote-tally-r3.png)

_16:50:46 UTC — out/flow/49-host-vote-tally-r3.png_

### 50. Moderator console during the Werewolves step, round 4

![Moderator console during the Werewolves step, round 4](out/flow/50-host-night-pack-r4.png)

_16:50:47 UTC — out/flow/50-host-night-pack-r4.png_

### 51. Player phone while the village sleeps, round 4

![Player phone while the village sleeps, round 4](out/flow/51-player-night-wait-r4.png)

_16:50:49 UTC — out/flow/51-player-night-wait-r4.png_

### 52. Dawn review, round 4: the night resolves (Dax, Finn, Elin, Gale, Hana died)

![Dawn review, round 4: the night resolves (Dax, Finn, Elin, Gale, Hana died)](out/flow/52-host-dawn-review-r4.png)

_16:50:50 UTC — out/flow/52-host-dawn-review-r4.png_

### 53. Player phone at dawn, round 4

![Player phone at dawn, round 4](out/flow/53-player-dawn-r4.png)

_16:50:52 UTC — out/flow/53-player-dawn-r4.png_

### 54. Day 4 opens on the moderator console with nominations closed

![Day 4 opens on the moderator console with nominations closed](out/flow/54-host-day-r4.png)

_16:50:53 UTC — out/flow/54-host-day-r4.png_

### 55. Player phone during day 4

![Player phone during day 4](out/flow/55-player-day-r4.png)

_16:50:55 UTC — out/flow/55-player-day-r4.png_

### 56. Day 4 nomination: Ada names Bram

![Day 4 nomination: Ada names Bram](out/flow/56-host-nomination-r4.png)

_16:50:56 UTC — out/flow/56-host-nomination-r4.png_

### 57. Player phone during the nomination of Bram

![Player phone during the nomination of Bram](out/flow/57-player-nomination-r4.png)

_16:50:58 UTC — out/flow/57-player-nomination-r4.png_

### 58. Voting opens in round 4 — the live vote ledger starts filling

![Voting opens in round 4 — the live vote ledger starts filling](out/flow/58-host-voting-r4.png)

_16:51:00 UTC — out/flow/58-host-voting-r4.png_

### 59. Player phone at voting time in round 4

![Player phone at voting time in round 4](out/flow/59-player-voting-r4.png)

_16:51:02 UTC — out/flow/59-player-voting-r4.png_

### 60. Vote ledger filling up, round 4

![Vote ledger filling up, round 4](out/flow/60-host-vote-tally-r4.png)

_16:51:03 UTC — out/flow/60-host-vote-tally-r4.png_

### 61. Game over on the moderator console — village wins (Every Werewolf and Vampire is gone.)

![Game over on the moderator console — village wins (Every Werewolf and Vampire is gone.)](out/flow/61-host-results.png)

_16:51:06 UTC — out/flow/61-host-results.png_

### 62. Player phone showing the final result — village wins

![Player phone showing the final result — village wins](out/flow/62-player-results.png)

_16:51:08 UTC — out/flow/62-player-results.png_

## What happened, step by step

- **16:49:25** — phase: LOBBY, 1 alive
- **16:49:34** — phase: DEALING (round 1), 9 alive
- **16:49:39** — phase: NIGHT (round 1), 9 alive
  - night step: Werewolves (2 actors)
  - player-7-Gale: night action {"choice":"identify"}
  - player-2-Bram: night action {"choice":"identify"}
  - night step: Seer (1 actor)
  - player-8-Hana: night action {"targetId":"d7c6ba3d-5a43-4c5d-8047-48347f49e9d4"}
- **16:49:48** — phase: DAWN_REVIEW (round 1), 9 alive
- **16:49:51** — phase: DAY (round 1), 9 alive
  - player-4-Dax: nominated 6a7dafe4-bd78-4326-b50a-a819e26eec13
- **16:49:56** — phase: VOTING (round 1), 9 alive
  - player-5-Elin: seconded the nomination
  - player-6-Finn: voted die
  - player-4-Dax: voted die
  - player-8-Hana: voted die
  - player-7-Gale: voted die
  - player-5-Elin: voted die
  - player-9-Ivo: voted die
  - player-2-Bram: voted die
  - player-1-Ada: voted die
- **16:50:00** — phase: NIGHT (round 2), 8 alive
  - night step: Werewolves (2 actors)
  - player-3-Cora: voted die
  - player-7-Gale: night action {"targetId":"d7c6ba3d-5a43-4c5d-8047-48347f49e9d4"}
  - player-2-Bram: night action {"targetId":"d7c6ba3d-5a43-4c5d-8047-48347f49e9d4"}
  - night step: Seer (1 actor)
  - player-8-Hana: night action {"targetId":"39a6ffe2-9eb8-48e8-86c1-8de82d6e8097"}
- **16:50:10** — phase: DAWN_REVIEW (round 2), 8 alive
- **16:50:13** — phase: DAY (round 2), 7 alive
  - player-5-Elin: nominated bbb615ce-c137-445e-b508-6d12aadeb7ea
- **16:50:17** — phase: VOTING (round 2), 7 alive
  - player-9-Ivo: seconded the nomination
  - player-9-Ivo: voted die
  - player-5-Elin: voted die
  - player-7-Gale: voted die
  - player-1-Ada: voted die
  - player-8-Hana: voted die
  - player-3-Cora: voted die
- **16:50:21** — phase: NIGHT (round 3), 6 alive
  - night step: Werewolves (1 actor)
  - player-2-Bram: voted live
  - player-2-Bram: night action {"targetId":"39a6ffe2-9eb8-48e8-86c1-8de82d6e8097"}
  - night step: Seer (1 actor)
  - player-8-Hana: night action {"targetId":"431d0ea8-1dec-4977-ad0a-ba24bc8828be"}
- **16:50:31** — phase: DAWN_REVIEW (round 3), 6 alive
- **16:50:34** — phase: DAY (round 3), 5 alive
  - player-9-Ivo: nominated 7142cb3c-d577-4bef-92fa-b7edc636e5ec
- **16:50:39** — phase: VOTING (round 3), 5 alive
  - player-1-Ada: seconded the nomination
  - player-9-Ivo: voted die
  - player-1-Ada: voted die
  - player-8-Hana: voted die
  - player-2-Bram: voted die
- **16:50:43** — phase: NIGHT (round 4), 4 alive
  - night step: Werewolves (1 actor)
  - player-3-Cora: voted die
  - player-2-Bram: night action {"targetId":"431d0ea8-1dec-4977-ad0a-ba24bc8828be"}
- **16:50:48** — phase: DAWN_REVIEW (round 4), 4 alive
- **16:50:51** — phase: DAY (round 4), 3 alive
  - player-1-Ada: nominated a0af5e52-463c-48dd-8c1e-5cdef30f757b
- **16:50:56** — phase: VOTING (round 4), 3 alive
  - player-3-Cora: seconded the nomination
  - player-1-Ada: voted die
  - player-2-Bram: voted die
- **16:50:59** — phase: ENDED (round 4), 2 alive
- **16:50:59** — game ended: village wins (Every Werewolf and Vampire is gone.)
- **16:50:59** — game ended: village wins (Every Werewolf and Vampire is gone.)
- **16:50:59** — game ended: village wins (Every Werewolf and Vampire is gone.)
- **16:50:59** — game ended: village wins (Every Werewolf and Vampire is gone.)
- **16:50:59** — game ended: village wins (Every Werewolf and Vampire is gone.)
- **16:50:59** — game ended: village wins (Every Werewolf and Vampire is gone.)
- **16:50:59** — game ended: village wins (Every Werewolf and Vampire is gone.)
- **16:50:59** — game ended: village wins (Every Werewolf and Vampire is gone.)
- **16:50:59** — game ended: village wins (Every Werewolf and Vampire is gone.)
- **16:50:59** — game ended: village wins (Every Werewolf and Vampire is gone.)
  - player-3-Cora: voted die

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

- `moderator`: 12 accepted actions, 0 rejected
- `player-4-Dax`: 3 accepted actions, 0 rejected
- `player-6-Finn`: 2 accepted actions, 0 rejected
- `player-5-Elin`: 5 accepted actions, 0 rejected
- `player-7-Gale`: 5 accepted actions, 0 rejected
- `player-9-Ivo`: 6 accepted actions, 0 rejected
- `player-8-Hana`: 7 accepted actions, 0 rejected
- `player-1-Ada`: 7 accepted actions, 0 rejected
- `player-2-Bram`: 9 accepted actions, 0 rejected
- `player-3-Cora`: 6 accepted actions, 0 rejected

_No rejected actions, agent errors or browser console errors were recorded during the run._
