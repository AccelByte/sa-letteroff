# Notes for coding agents

LetterOff is a browser word game and an AccelByte Gaming Services (AGS)
sample. Read `README.md` for the project and `docs/tutorial.md` for how the
online features work.

## Setting up AGS for this game

`ags/setup.json` lists every AGS resource the game needs, in order and with
exact settings. When asked to set LetterOff up in someone's AGS environment:

1. **Get the inputs.** You need the base URL, the game namespace and the
   public IAM client ID (`inputs` in the manifest). Ask for any that are
   missing. Don't guess a namespace.
2. **Check the prerequisites.** The public IAM client and Device login are
   created by the person in the Admin Portal (`prerequisites`). If you can
   read IAM, confirm the client is public and Device login is active, and stop
   with clear instructions if not.
3. **Check what already exists.** For each step, read the namespace first
   (`existsIf`). Never delete or overwrite an existing resource. If one exists
   with different settings, report the difference and ask.
4. **Show the plan before any admin change.** List what you will create and
   what you will skip, and wait for the person to confirm.
5. **Create the missing resources** in manifest order (`dependsOn`), with the
   listed settings. Confirm request field names against your tool's schema
   (the AGS CLI, or the AccelByte AGS API MCP server from the AccelByte AI
   Plugin) before sending.
6. **Write the config.** Create `.env.local` from `.env.example` with the
   values in `config`. Only public values go there.
7. **Verify** with the `verify` list, then tell the person what you created,
   what you skipped and what to try next.

Operator credentials are for setup only. Never write them, tokens or client
secrets to `.env.local`, any other file, or a commit. The game itself only
ever uses the public client and player tokens.

## Working on the code

- Rules live in `src/game/` as plain TypeScript with no React or browser APIs
  (ESLint enforces this). Time and random seeds are passed in.
- Online play goes through the `OnlineBackend` interface in
  `src/net/backend.ts`. Keep `src/net/mock/` in step with `src/net/ags/` so
  the game runs the same against both.
- If you change the leader or member storage format in
  `src/game/online/protocol.ts`, bump `PROTOCOL_VERSION`.
- Before finishing: `npm run lint`, `npm run typecheck`, `npm test` and
  `npm run build` must pass.
- `docs/tutorial.md` is also the in-game tutorial at `/tutorial/`
  (`scripts/tutorial.ts`). Keep its code excerpts in step with the code.
