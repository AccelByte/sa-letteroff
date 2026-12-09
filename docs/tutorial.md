# Take a Word Game Online with AccelByte Gaming Services

Imagine a word game you can play against a friend in the browser. A letter appears, you both type words that start with it, and whoever plays a word first keeps it. After three rounds, the winner goes on a leaderboard.

This tutorial breaks down how to build that with AccelByte Gaming Services (AGS). AGS signs players in, puts them in a shared game session, tells each player when the session changes, pairs strangers through matchmaking, and stores match history, statistics and leaderboards. The game itself runs in the two browsers. There is no dedicated game server and no peer-to-peer connection.

The example is LetterOff, a small React and TypeScript game. It starts as a single-player game against a bot, and every online feature is added on top of that without changing the game rules.

By the end, you will know how to:

- Map a real-time two-player game to AGS services.
- Configure IAM, Session, Matchmaking, Statistics and Leaderboard for it.
- Sign players in as guests with a public client and no secret.
- Keep a match in session storage and update both players from Lobby notifications.
- Settle conflicts, such as two players entering the same word, in one place.
- Start every round at the same moment on both screens.
- Save finished matches and rank players.

## 1. Define the game rules

Start with what players do before choosing any service:

- Each round shows a random letter after a 3-second countdown. No letter repeats within a match.
- Players type English words that start with the letter. Each valid word scores 1 point.
- Both players play at the same time, and each word can only be played once per round. Whoever plays it first keeps it.
- A match has 1, 3 or 5 rounds of 30 seconds, 1 minute or 3 minutes.
- Online matches count towards two rankings: total wins, and the sum of each player's best 60-second score for every letter from A to Z.

Playing online adds four problems that most real-time multiplayer games share:

| Problem | What has to happen |
|---|---|
| Same round | Both players see the same letter and timer, starting at the same moment. |
| Live updates | Each player's words appear on the other screen as they are played. |
| Ties | When both players enter the same word at almost the same time, exactly one gets the point, and both screens agree on who. |
| Leaving | If one player drops, the other isn't left waiting. |

Keep track of where each piece of state lives, because it decides who is allowed to change it:

| State | Who writes it | Where it lives |
|---|---|---|
| Letter, round timers, scores, who owns each word | The host | AGS session, leader storage |
| A player's name and the words they've tried | That player | AGS session, their member storage |
| Match history and lifetime totals | That player | AGS Cloud Save, private player record |
| Wins and letter bests | That player | AGS Statistics |

## 2. Choose the AGS services

Every part of playing online maps to a service AGS already has:

| Responsibility | AGS service | What LetterOff uses it for |
|---|---|---|
| Identify the player | IAM | Guest login with a device ID and a public client |
| Put two players in one match | Session V2 | A game session with server type `NONE`, and its join code |
| Hold the shared match state | Session V2 session storage | Leader storage for the host, member storage for each player |
| Tell players something changed | Lobby | `OnSessionStorageChanged` notifications that carry the new data |
| Notice a player who dropped | Lobby + Session V2 | Member status changes when a player's Lobby connection closes |
| Pair strangers | Matchmaking V2 | A 1v1 match pool that creates the session for both players |
| Agree on the time | Basic | The server time, to measure each player's clock offset |
| Keep match history | Cloud Save | A private player record with the last 100 matches |
| Show names on the boards | Cloud Save | A small public player record with the display name |
| Rank players | Statistics + Leaderboard V3 | Client-set stats ranked by two all-time leaderboards |

The interesting part is the shared match state. Since there's no game server, the AGS game session holds the match. The session leader acts as the host and writes the round state to leader storage, which only the leader can write. Each player writes their own words to their member storage, which only they can write. Every write triggers a Lobby notification to both players.

![Both browsers only talk to AGS. The game session holds the match, and Lobby tells each player when it changes.](tutorial-images/diagram-architecture.png)

### Where this approach stops

Running the match in the players' browsers works for a casual game. It also means the host's browser checks words and scores rounds, and each browser updates its own statistics. Section 13 covers what to change before using the same design for a competitive game.

## 3. Run the local version first

LetterOff was built as a single-player game against a bot first, so the online work could focus on connecting players rather than fixing the game. You need Node.js 22.12 or later:

```sh
git clone <this repository>
cd letteroff
npm ci
npm run dev
```

Open the URL Vite prints and play the bot. No AGS account is needed yet.

![The local version: one player against a bot.](tutorial-images/bot-match.png)

Two decisions made the online version easier to add.

**The rules don't know about the UI or the network.** Letters, word checks, scoring, the bot and the host's round flow are plain TypeScript in `src/game/`. They don't read the clock or call `Math.random()` themselves, so the same code runs a bot match, an online match and the unit tests.

**Online play goes through one interface.** The game never calls AGS directly. It only sees `OnlineBackend`:

```ts
// src/net/backend.ts (shortened)
export interface OnlineBackend {
  login(): Promise<Player>;
  serverTime(): Promise<number>;
  createRoom(): Promise<SessionSnapshot>;
  joinByCode(code: string): Promise<SessionSnapshot>;
  getSession(sessionId: string): Promise<SessionSnapshot>;
  leaveSession(sessionId: string): Promise<void>;
  writeLeaderStorage(sessionId: string, data: LeaderState): Promise<void>;
  writeMemberStorage(sessionId: string, userId: string, data: MemberState): Promise<void>;
  createTicket(): Promise<string>;
  getTicket(ticketId: string): Promise<TicketStatus>;
  cancelTicket(ticketId: string): Promise<void>;
  subscribe(listener: (event: BackendEvent) => void): () => void;
}
```

There are two implementations. `AgsBackend` calls AGS. `MockBackend` runs in the browser with `localStorage` and `BroadcastChannel`, and copies the AGS rules that matter: only the leader writes leader storage, each player writes only their own member storage, and rooms have join codes.

With the mock backend, two tabs of one browser can already play each other. Open the game in two tabs, choose **Play online > Create room** in one, and join with the code in the other. Everything in sections 6 to 10 runs the same way against the mock and against AGS.

## 4. Configure AGS

You need an AGS namespace and an Admin Portal account that can manage IAM, Session, Matchmaking, Statistics and Leaderboard in it. If you don't have one, [sign up for AGS](https://prod.gamingservices.accelbyte.io/auth/register?utm_source=bitbucket&utm_medium=source-code&utm_campaign=sa-content&utm_content=letteroff-tutorial) and create a game namespace.

Start with the public IAM client and device login (4.1 and 4.2) in the Admin Portal. After that, there are two ways to create the rest:

- **With a coding agent (4.3).** [`ags/setup.json`](../ags/setup.json) lists every AGS resource the game needs, in order and with exact settings, and [`AGENTS.md`](../AGENTS.md) tells a coding agent how to apply it. You paste one prompt.
- **By hand (4.4 to 4.7).** The same resources, step by step in the Admin Portal, with the reason for each setting.

Both end in the same namespace setup. [ags-setup.md](ags-setup.md) has the exact requests and the AGS behaviour verified while building the sample.

### 4.1 Create a public IAM client

In **Identity & Access > IAM Clients**, create a client for the browser:

| Setting | Value |
|---|---|
| Client type | Public (no secret) |
| Redirect URI | `http://127.0.0.1` |
| Permissions | None |

The client needs no permissions because every call carries the signed-in player's own token. Anything in a browser build is visible to players, so never put a confidential client in it.

### 4.2 Turn on device login

In **3rd Party Integrations > Auth & Account Linking**, add the **Device** platform with redirect URI `http://127.0.0.1` and set it to **Active**. This lets a browser sign in with a device ID it made up, without a sign-up form.

### 4.3 Create the rest with a coding agent

You need a coding agent, such as Claude Code or Codex, that can call AGS admin APIs in your namespace. The [AccelByte AI Plugin](https://github.com/AccelByte/ai-plugins) adds AGS knowledge and sets up the AccelByte AGS API MCP server; the AGS CLI works too. Open the LetterOff folder in the agent and send:

```prompt
Set up LetterOff in my AGS environment, following AGENTS.md and ags/setup.json.
Base URL: https://<your-environment>.gamingservices.accelbyte.io
Namespace: <your game namespace>
Public client ID: <the client ID from 4.1>
```

The agent:

1. checks that the public client and device login from 4.1 and 4.2 are in place;
2. checks what already exists in the namespace, and never overwrites it;
3. shows you the plan and waits for your go-ahead before any admin change;
4. creates the session template, the matchmaking ruleset and pool, 28 statistics and 2 leaderboards;
5. writes `.env.local` (4.8);
6. verifies a guest login and creating a room, and tells you what it created.

Read the plan before you approve it. Operator access is for setup only: credentials and tokens must never end up in `.env.local`, another file or a commit. The game itself only uses the public client and player tokens.

To do it by hand instead, or to see why each setting is what it is, follow 4.4 to 4.7.

### 4.4 Create the session template

In **Multiplayer > Game Sessions > Session Configurations**, create a template named `letteroff-room`:

| Setting | Value | Why |
|---|---|---|
| Server type | `NONE` | No dedicated server and no peer-to-peer |
| Min / max players | 1 / 2 | The host waits alone until the friend joins |
| Joinability | Invite only | Rooms aren't listed, but join codes still work |
| Auto join | On | Matchmade players join without an invite |
| Auto leave | On | A player is in at most one LetterOff session |
| Inactive timeout | 30 s | A dropped player is removed after 30 seconds |
| TTL | 2 hours | Abandoned sessions clean themselves up |

AGS gives each session a 6-character join code. LetterOff shows it as the room code.

![The letteroff-room session template in the Admin Portal.](tutorial-images/portal-session-template.jpg)

### 4.5 Set up matchmaking

In **Multiplayer > Matchmaking**, create a ruleset named `letteroff-1v1`:

```json
{
  "alliance": { "min_number": 2, "max_number": 2, "player_min_number": 1, "player_max_number": 1 },
  "match_options": { "options": [{ "name": "protocol", "type": "all" }] },
  "rebalance_enable": false
}
```

Then create a match pool named `letteroff-quick` that uses ruleset `letteroff-1v1`, session template `letteroff-room`, the `default` match function and 60-second tickets.

The game sends a `protocol` attribute with every ticket. The `all` match option only pairs tickets with the same value, so two builds with different online formats never end up in one match.

### 4.6 Create the statistics

In **Statistics > Configurations**, create 28 statistics. All use minimum 0, default 0, **Set by: Client**, public, and no cycles.

| Stat code | Maximum | Updated with |
|---|---|---|
| `letteroff-wins` | none (increment only) | `INCREMENT` by 1 for each online win |
| `letteroff-best-a` to `letteroff-best-z` | 500 | `MAX` with that letter's score in a 60-second online round |
| `letteroff-az-best` | 13000 | `OVERRIDE` with the sum of the 26 letter bests |

![The letter-best statistics in the Admin Portal.](tutorial-images/portal-statistics.jpg)

### 4.7 Create the leaderboards

In **Leaderboards**, create two Leaderboard V3 boards, both all time and descending, with no cycles:

| Leaderboard code | Stat code |
|---|---|
| `letteroff-total-wins` | `letteroff-wins` |
| `letteroff-az-best` | `letteroff-az-best` |

Cloud Save and Lobby need no setup.

### 4.8 Point the game at your namespace

Copy `.env.example` to `.env.local` and fill it in:

```sh
VITE_BACKEND_MODE=ags
VITE_AGS_BASE_URL=https://<your-environment>.gamingservices.accelbyte.io
VITE_AGS_NAMESPACE=<your game namespace>
VITE_AGS_CLIENT_ID=<the public client ID from 4.1>
VITE_AGS_SESSION_TEMPLATE=letteroff-room
VITE_AGS_MATCH_POOL=letteroff-quick
```

If a coding agent did the setup, it has already written this file. Every `VITE_` value ends up in the page, so only public values go here. `.env.local` is git-ignored.

Run `npm run dev` again. In AGS mode, the Vite dev server forwards the AGS paths (`/iam`, `/session`, `/match2`, `/basic`, `/cloudsave`, `/social`, `/leaderboard` and the `/lobby` WebSocket) to your environment, so the browser only talks to `localhost`. See `vite.config.ts`.

## 5. Sign players in as guests

Each browser makes up a random device ID, keeps it in `localStorage`, and exchanges it for a player token. The client ID goes in a Basic header with an empty secret:

```ts
// src/net/ags/auth.ts
// this.basic = `Basic ${btoa(`${clientId}:`)}`
async login(): Promise<TokenInfo> {
  const data = await agsRequest(this.fetchImpl, 'POST', `${this.apiBase}/iam/v3/oauth/platforms/device/token`, {
    headers: { Authorization: this.basic },
    form: { device_id: this.deviceId, skipSetCookie: 'true' },
  });
  return this.accept(data);
}
```

The token stays in memory. `AgsAuth` refreshes it at 80% of its lifetime, and if the refresh fails it simply logs in again with the same device ID. The same browser profile always comes back as the same player, with the same history and rankings.

One login is shared by the whole page. Online play, Cloud Save and the leaderboards all get their token from the same `AgsAuth`, so a player signs in once per page load, and only when they first need AGS.

After login, the game opens the Lobby WebSocket. Browsers can't set an `Authorization` header on a WebSocket, so the access token goes in the subprotocol, as the AccelByte Web SDK does:

```ts
// src/net/ags/lobby.ts
const token = await this.getToken();
const socket = this.createSocket(this.url, token); // new WebSocket(url, token)
```

The Lobby connection does two jobs. It delivers notifications (section 8), and when it closes, AGS marks the player as disconnected in their session. That is how the other player finds out someone left.

## 6. Create and join rooms

A room is an AGS game session created from the `letteroff-room` template. The host creates it:

```ts
// src/net/ags/agsBackend.ts
async createRoom(): Promise<SessionSnapshot> {
  const data = await this.call('POST', this.session('/gamesession'), {
    body: {
      configurationName: this.config.sessionTemplate,
      attributes: { game: 'letteroff', protocol: PROTOCOL_VERSION },
    },
  });
  return toSnapshot(data);
}
```

The response includes the session's join code. The friend types it in:

```ts
async joinByCode(code: string): Promise<SessionSnapshot> {
  const data = await this.call('POST', this.session('/gamesessions/join/code'), {
    body: { code: code.trim().toUpperCase() },
  });
  return toSnapshot(data);
}
```

A 404 or 400 means no room has that code, and a 409 means the room is full. The game turns both into messages a player can read.

![Both players in the same room. The host starts the match.](tutorial-images/room-code.jpg)

### Quick match

For a random opponent, each player creates a matchmaking ticket in the `letteroff-quick` pool:

```ts
const data = await this.call('POST', this.match('/match-tickets'), {
  body: { matchPool: this.config.matchPool, attributes: { protocol: PROTOCOL_VERSION }, latencies: {} },
});
```

When AGS pairs two tickets, it creates a game session from the same template with both players already in it, and sends a Lobby notification. The game reads the ticket, gets the session ID, and from there a quick match runs exactly like a room. The player AGS makes session leader becomes the host.

## 7. Keep the match in session storage

Session V2 gives every game session two kinds of storage:

- **Leader storage**, which only the session leader can write.
- **Member storage**, one per player, which only that player can write.

Both are JSON objects that any member can read. LetterOff stores the whole match in them:

```ts
// src/game/online/protocol.ts (shortened)
export interface LeaderState {
  settings: OnlineSettings;        // rounds and seconds per round
  phase: 'waiting' | 'countdown' | 'playing' | 'round-over' | 'finished';
  roundIndex: number;
  letter: string | null;
  countdownEndsAt: number | null;  // when the letter is revealed
  roundEndsAt: number | null;
  results: OnlineRoundResult[];
  claims: { host: string[]; guest: string[]; rejected: string[] };
}

export interface MemberState {
  name: string;
  roundIndex: number;
  words: string[];                 // every word this player tried this round
  finished: boolean;
  seenResults: number;
}
```

Writing is one `PATCH` per storage:

```ts
// src/net/ags/agsBackend.ts
async writeLeaderStorage(sessionId: string, data: LeaderState): Promise<void> {
  await this.call('PATCH', this.session(`/sessions/${sessionId}/storage/leader`), { body: data });
}

async writeMemberStorage(sessionId: string, userId: string, data: MemberState): Promise<void> {
  await this.call('PATCH', this.session(`/sessions/${sessionId}/storage/users/${userId}`), { body: data });
}
```

Two rules keep this reliable:

1. **Always send the whole object.** A write replaces what was stored, so each writer keeps the latest full state and sends all of it. If a write is in flight, new changes wait and go out together in the next one.
2. **Validate everything you read.** The other player's storage comes from their browser. `src/game/online/protocol.ts` checks the shape and limits of every state before the game uses it.

## 8. Update both players from Lobby notifications

Every storage write makes AGS send an `OnSessionStorageChanged` notification over Lobby to every member of the session, including the writer. The payload is base64 JSON with the session ID, the player who wrote, and the data that was written:

```ts
// src/net/ags/agsBackend.ts (shortened)
export function storageChangeFrom(message: LobbyMessage) {
  if (message.topic !== 'OnSessionStorageChanged' || !message.payload) return null;
  const p = JSON.parse(atob(message.payload));
  return {
    sessionId: p.SessionID,
    storage: { kind: p.IsLeader === true ? 'leader' : 'member', userId: p.ActorUserID, data: p.StorageChanges },
  };
}
```

Since the notification already carries the new value, the game applies it straight away instead of reading the session again, and ignores notifications for its own writes:

```ts
// src/online/controller.ts
if (event.storage && snapshot && event.sessionId === snapshot.id) {
  if (event.storage.userId === this.state.userId) return; // our own write
  const { kind, userId, data } = event.storage;
  this.applySnapshot(
    kind === 'leader'
      ? { ...snapshot, leaderStorage: data }
      : { ...snapshot, memberStorage: { ...snapshot.memberStorage, [userId]: data } },
  );
  return;
}
```

Notifications are fast, but treat them as hints. The game also reads the session every 1.5 seconds, so a missed notification only delays an update. When a read returns storage that's older than what a notification already delivered, the game keeps the newer one.

## 9. Decide who owns a word

Ties need the most care. Since whoever plays a word first keeps it, one side has to make the call, and in LetterOff that's the host. Here's what happens when the guest plays a word:

1. **Guest plays a word.** It shows as pending on the guest's screen.
2. **Claim is written.** The word is added to the guest's member storage.
3. **Host is notified.** Lobby delivers the guest's storage to the host.
4. **Host decides.** The host checks the word list and whether it already has the word, then writes the owner to leader storage.
5. **Guest is notified.** The word is confirmed, or struck through if the host got there first.

![Following a guest's word through AGS.](tutorial-images/diagram-word-flow.png)

The host's decision is a plain function in the rules code. It goes through the guest's words in the order they were played, so a word that arrived first wins:

```ts
// src/game/online/host.ts
export function acceptGuestClaims(state: LeaderState, dictionary: Dictionary, guestWords: readonly string[]) {
  if (state.phase !== 'playing' || !state.letter) return state;
  const { host, guest, rejected } = state.claims;
  const decided = new Set([...guest, ...rejected]);
  const owned = new Set([...host, ...guest]);
  const accepted: string[] = [];
  const turnedDown: string[] = [];
  for (const word of guestWords) {
    if (decided.has(word)) continue;
    decided.add(word);
    const valid = checkWord(dictionary, state.letter, word, new Set()).ok;
    if (valid && !owned.has(word)) {
      accepted.push(word);
      owned.add(word);
    } else {
      turnedDown.push(word);
    }
  }
  return { ...state, claims: { host, guest: [...guest, ...accepted], rejected: [...rejected, ...turnedDown] } };
}
```

The host's own words go through `claimHostWord`, which first handles any guest claims it has already received. Because one player decides every word in the order it arrives, both screens always show the same owner and the same score.

![The guest's word waits as pending (…) until the host confirms it.](tutorial-images/word-claim-pending.jpg)

## 10. Start every round at the same time

If the guest starts its round timer when it receives the update, it always starts a little after the host. LetterOff avoids that by putting the round times on the AGS clock.

When a player signs in, it reads the AGS server time a few times and keeps the sample with the shortest round trip:

```ts
// src/online/controller.ts
for (let i = 0; i < CLOCK_SAMPLES; i++) {
  const sent = this.now();
  const server = await this.backend.serverTime(); // GET /basic/v1/public/misc/time
  const received = this.now();
  const rtt = received - sent;
  if (!best || rtt < best.rtt) best = { rtt, offset: server - (sent + received) / 2 };
}
this.clockOffset = best ? Math.round(best.offset) : null;
```

When the host starts a round, it writes the letter, the reveal time and the end time to leader storage in one write, at the start of the 3-second countdown:

```ts
// src/game/online/host.ts
const countdownEndsAt = now + countdownMs;   // now is the host's AGS time
return {
  ...state,
  phase: 'countdown',
  roundIndex: state.roundIndex + 1,
  letter,
  countdownEndsAt,
  roundEndsAt: countdownEndsAt + state.settings.roundSeconds * 1000,
  clock: 'server',
  claims: emptyClaims(),
};
```

The update reaches the guest well before the countdown ends. Each player converts the AGS times to their own clock with their offset, so both screens reveal the letter and end the round together. If the host couldn't read the server time, it marks the times as `host`. In that case, or if the guest couldn't read it, the guest times each phase from when it sees it.

![Round times are written on the AGS clock, so both players reveal the letter together.](tutorial-images/diagram-round-timing.png)

## 11. Save matches and rank players

When a match ends, each player saves it to a private Cloud Save player record, `letteroff-history`, with their last 100 matches and lifetime totals. A plain player record can only be read by its owner:

```ts
// src/net/ags/agsProfile.ts
await this.call('PUT', `${apiBase}/cloudsave/v1/namespaces/${namespace}/users/${userId}/records/letteroff-history`, {
  body: progress,
});
```

If AGS can't be reached, the match waits in a small outbox in `localStorage` and is sent later.

For rankings, each player updates their own statistics in one bulk call. Only player-versus-player matches count, and only 60-second rounds count towards letter bests:

```ts
const changes = [
  { statCode: 'letteroff-best-g', updateStrategy: 'MAX', value: 5 },
  { statCode: 'letteroff-wins', updateStrategy: 'INCREMENT', value: 1 },
];
await this.call('PUT', `${apiBase}/social/v2/public/namespaces/${namespace}/users/${userId}/statitems/value/bulk`, {
  body: changes,
});
```

`MAX` keeps the higher value, so a weaker round never lowers a letter best. After the update, the game reads the 26 letter bests back and writes their sum to `letteroff-az-best` with `OVERRIDE`.

The two leaderboards rank those statistics. To show names instead of user IDs, each player also writes a public record, `letteroff-profile`, with their display name, and the leaderboard screen reads the names for a whole page of players with one bulk call:

```ts
const page = await this.call('GET', `${apiBase}/leaderboard/v3/public/namespaces/${namespace}/leaderboards/letteroff-az-best/alltime?offset=0&limit=20`);
const names = await this.call('POST', `${apiBase}/cloudsave/v1/namespaces/${namespace}/users/bulk/records/letteroff-profile/public`, {
  body: { userIds: page.data.map((row) => row.userId) },
});
```

![The A–Z best board in the game and in the AGS Admin Portal.](tutorial-images/leaderboard-game-and-portal.png)

## 12. Verify the complete loop

### Acceptance checklist

Use two browsers, or a normal and a private window, so you have two guest players:

- [ ] Both players sign in without a form, and reloading keeps the same player.
- [ ] One player creates a room, the other joins with the code, and both see each other in the room.
- [ ] Quick match started in both browsers puts them in the same match.
- [ ] Both screens reveal each letter at the same moment.
- [ ] A word typed in one browser appears in the other within about a second.
- [ ] When both players enter the same word, exactly one gets it, and both screens show the same owner.
- [ ] Closing one browser mid-match ends the match for the other within 30 seconds.
- [ ] After a 60-second match, both players see it in **Match history**.
- [ ] A few seconds later, the **Leaderboard** shows the winner under **Total wins** and both players under **A–Z best**, and the Admin Portal shows the same points.

### Automated checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

The online controller is tested by having two controllers play full matches against the in-memory mock backend, including one with the delays measured against live AGS (`src/online/latency.sim.test.ts`). The rules in `src/game/` have their own unit tests.

## 13. Adapt the design for your game

LetterOff keeps everything in the browser to show how far a casual game can go with AGS alone. Change these parts before using the same design in a game where rankings matter:

| Area | In LetterOff | For a released game |
|---|---|---|
| Scoring and statistics | The host scores rounds, and each player updates their own statistics (`setBy: CLIENT`). A modified client could post a fake score. | Set the statistics to server-only and update them from a trusted service, such as an [AGS Extend](https://docs.accelbyte.io/gaming-services/modules/foundations/extend/) app that recomputes results from the session. |
| Host leaves | The match ends. | Hand the round flow to the new session leader, using the state already in leader storage. |
| Accounts | One browser profile is one guest. Clearing site data starts a new player. | Add a proper login and account linking, so players keep their history across devices. |
| Hosting | The Vite dev server proxies AGS paths. | On AGS Private Cloud, ask AccelByte to allow your web domain. On Public Cloud, serve the game behind a proxy that forwards the same paths. |
| Timing data | The guest receives the letter at the start of the countdown. | Fine for a casual game. A competitive game could reveal it from a server at the reveal time. |

The rest carries over: one session per match, leader storage for the referee, member storage for each player's input, Lobby notifications applied directly, and times written on the server clock.

To plan the same design for your own game with a coding agent, open your game's project, put this repository somewhere the agent can read it, and send:

```prompt
Read the LetterOff sample (docs/tutorial.md and src/net/ags/) as a reference.
Plan how my game can use the same approach: AGS guest login, one Session V2
game session per match with leader and member storage, Lobby storage
notifications, and Statistics with Leaderboards. List what my game would keep
in each storage, which player decides conflicts, and which AGS resources I need.
Show me the plan before changing any code.
```

## 14. Explore the implementation

| File | What it shows |
|---|---|
| [`src/net/backend.ts`](../src/net/backend.ts) | The `OnlineBackend` interface both backends implement |
| [`src/net/ags/auth.ts`](../src/net/ags/auth.ts) | Device login, token refresh |
| [`src/net/ags/agsBackend.ts`](../src/net/ags/agsBackend.ts) | Sessions, join codes, session storage, matchmaking tickets, server time |
| [`src/net/ags/lobby.ts`](../src/net/ags/lobby.ts) | The Lobby WebSocket and reconnects |
| [`src/net/ags/agsProfile.ts`](../src/net/ags/agsProfile.ts) | Cloud Save records, statistics, leaderboards |
| [`src/game/online/protocol.ts`](../src/game/online/protocol.ts) | The leader and member storage formats, and their validation |
| [`src/game/online/host.ts`](../src/game/online/host.ts) | The host's round flow and word decisions |
| [`src/online/controller.ts`](../src/online/controller.ts) | One player's side of an online match |
| [`src/net/mock/mockBackend.ts`](../src/net/mock/mockBackend.ts) | The in-browser stand-in for AGS |
| [`ags/setup.json`](../ags/setup.json) | Every AGS resource the game needs, for a coding agent or by hand |
| [`AGENTS.md`](../AGENTS.md) | How a coding agent sets up AGS and works on the code |
| [`docs/ags-setup.md`](ags-setup.md) | Every AGS setting and request, with behaviour verified against a live namespace |

## Build your own online game

Make the game fun locally, keep the rules separate from the UI, then connect it to AGS one feature at a time: sign-in, a shared session, notifications, matchmaking, then saves and rankings. All of the online features in LetterOff are built with AccelByte Gaming Services. [Sign up for AGS](https://prod.gamingservices.accelbyte.io/auth/register?utm_source=bitbucket&utm_medium=source-code&utm_campaign=sa-content&utm_content=letteroff-tutorial) to try it in your own game.
