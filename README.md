# MyHQ

MyHQ is a local office where AI agents work in rooms, one room per project, and
bring you what needs your approval. It runs on your own machine: agents run
through the official Claude Code binary (`claude -p`), and everything an agent
wants to publish goes through your approval queue.

**Status: pre-alpha, in daily use by its author.** The four slices of the
plan are built (the core, the assistant on Telegram, the team and onboarding,
the animated floor), and what daily use asked for came on top: shared studios
that every room orders from, one queue gated by what the machine has free, a
surveillance room that shows the work as it is produced, a switchboard of
what is stuck with a supervisor agent that unblocks it, questions to an agent
outside of a run, room folders, guards on what an agent reads and writes, and
a settings page. Expect the schemas of the home to move between versions.

## The pages

- `/`: the floor, a small agency in isometric pixel art (lobby, your own
  office, one office per room, meeting room, kitchen) where agents type,
  think, walk to a colleague's desk or to your tray as their runs happen.
- `/bureau`: your desk, a click on your office away. Each object on it is a
  module: the pile of items to decide, the team, the feed, the queue, and the
  Standard, the switchboard of what is stuck.
- `/surveillance`: one tile per agent working now, with the piece it works on
  shown large (a video, an image, a 3D part, a text), what it says it is
  doing, and what waits in the queue.
- `/dossiers`: the room folders, what each room received and delivered.
- `/reglages`: the settings of the home in five tabs, with a room manager
  (pause, archive, label, delete a room, remove an agent).

The interface is in French for now; the code, the docs and the role templates
are in English, and agents write in the language of the home (`language` in
`myhq.json`).

## Concepts

- **Room**: one project. A folder with a `room.json` (target repository, agents,
  routines) and the role prompts of its agents.
- **Agent and role**: an agent is a role (a Markdown system prompt) plus a model,
  a list of allowed tools and a working directory. Roles are plain files you
  can read and edit by hand.
- **Run**: one execution of an agent, a `claude -p` process. Every run records
  its events, tokens and cost, has a soft deadline and a hard limit, and
  resumes its task after an interruption.
- **Routine**: a cron of an agent in `room.json`, with an optional task. It
  only starts runs when the agent is armed and the scheduler is on
  (`HQ_SCHEDULER=on`), through the same lock and daily cap as any run, and
  every firing is journaled.
- **Approval queue**: the only way an agent can put something out. A post, a
  public reply, an email or a pull request is submitted as a pending item,
  with the files it delivers (video, image, sound, 3D part, PDF) shown on the
  desk. You approve it, reject it, or ask for a revision, with a remark pinned
  on a point of an image or a frame if you want.
- **HQ MCP server**: a small MCP server that is the agents' only door to the
  office (messages, submissions, questions to you, status, memory, orders).
  Everything that goes through it is logged.
- **Shared room (studio)**: a room with `"shared": true` works for all the
  others. A project room orders from it with a message, and the studio
  delivers into the pile of the room that ordered. A project room can give
  it a **brief** (brand, references), joined to every run that works for it.
- **The queue and the machine**: agents run side by side with no fixed cap.
  What cannot start waits in one queue and starts by itself when the machine
  can take it: an agent may declare the RAM and GPU memory it needs, or hold
  them only for a heavy step (`hq_machine_hold`), and a veto command of your
  own can hold everything back (a game running, for example). You can put a
  task first.
- **Subjects and benches**: you can follow several pieces of work with the
  same agent, each in its own tab, and an agent marked `parallel` runs them
  at the same time, each on its own bench (a Git worktree of its own when the
  agent has one).
- **Questions**: writing to an agent from its sheet asks it something without
  starting a run; a run in progress hears what you write at its next status.
  An agent can also ask you (`hq_ask`), and a deliverable can carry questions.
- **The Standard and the supervisor**: the Standard lists what is stuck in
  every room (blocked tasks, tasks nothing takes, failed runs). An agent
  marked `"supervisor": true` reads it, checks the facts, relaunches what
  failed for a passing reason, and hands you only what needs a decision.
- **Notebook and door**: an agent may keep a notebook of what was agreed with
  you, in your notes vault. It never reads the rest of the vault: for a fact
  it needs, it asks the assistant through a guarded door and gets a short
  answer, never a file.
- **Guards**: MyHQ enforces itself where an agent may write and what it may
  read (hooks on the file tools), rather than trusting the CLI's path rules.
- **Room folders**: "one room, one folder". MyHQ files each approved delivery
  in the folder of its room, by drawer, and by order for a room that serves
  clients. Agents never write there.
- **Onboarding**: adding a project is itself an agent run that submits the
  proposed room to your approval queue (« Ajouter une salle », or `/salle
  <path>` on Telegram). The roles are instantiated from the templates below.
  On approval the room is written in your home
  and the developer's Git worktree is created; the project only gets a short
  block for its `CLAUDE.md`, which you add yourself. The receptionist of the
  floor can also propose one missing agent for an existing room.
- **The assistant on Telegram**: notifies you when an item waits for you or a
  run fails, lets you approve from your phone, and can be extended with
  commands of your own.

## Role templates

`templates/roles/` holds generic role prompts, in English, that onboarding
fills for a project through six placeholders (`{{project}}`, `{{targets}}`,
`{{audience}}`, `{{features}}`, `{{autonomy}}`, `{{guardrails}}`). They are
starting points: a role in your home is a plain file you rewrite as the agent
learns. Nothing in them belongs to a particular project.

| Kind | Templates |
| --- | --- |
| Project room | `dev`, `seo-content`, `video-social`, `community-watch`, `competitor-watch`, `aso-reviews`, `email-lifecycle`, `directories-partners`, `metrics-analyst` |
| Shared studio | `studio-script`, `studio-cold-read`, `studio-image`, `studio-video`, `studio-motion`, `studio-sound`, `studio-critique`, `studio-cad` |
| Library | `knowledge-watch`, `practice-audit` |

The studio templates carry what running a studio taught: an order names the
room that asked and the delivery goes back to its pile; an agent asks once
and says it waits rather than guessing; heavy steps hold the machine's memory
only while they last; and no maker rates its own work, a cold reader (for
scripts) and a cold critic (for frames and sound) who see nothing of the
author's intentions do. They name no tool: the tools and models installed on
your machine go in `{{targets}}` and `{{features}}`. The library keeps the
other agents current: `knowledge-watch` maintains one knowledge sheet per
trade from official sources, `practice-audit` questions how a trade works and
proposes changes, which you approve like anything else.

`templates/onboarding.md` and `templates/agent-proposal.md` are the prompts of
the onboarding agent and of the receptionist.

## Home directory

MyHQ loads your rooms, role prompts and data from a *home* directory, set by
the `MYHQ_HOME` environment variable (absolute path, or relative to the root of
this repository). The default is `./home`, which is ignored by Git. You can
also point it at a separate repository of your own, so that your prompts and
data never mix with the code.

```
<home>/
  rooms/
    <room>/
      room.json
      brief.md          what a studio must know to work for this room (optional)
      roles/
        <agent>.md
  assistant.json      the Telegram assistant: chat, voice, files, extensions
  myhq.json           settings of the home: language, machine, desk, export (optional)
  assistant/
    commands/         extensions for the Telegram assistant
  folders/            the room folders: what each room received and delivered
  data/               SQLite database, work directories and worktrees (ignored by Git)
```

See [docs/home-layout.md](docs/home-layout.md) for the `room.json`,
`assistant.json` and `myhq.json` schemas, the extension contract, and how to
plug an integration (an MCP server, the official GitHub one for example).

## The assistant on Telegram

Create a bot with BotFather, then set `HQ_TELEGRAM_BOT_TOKEN` and
`HQ_TELEGRAM_CHAT_ID` (your own chat with the bot) in `.env.local`. From then
on MyHQ sends you an alert when an item waits for your approval or a run fails.

To talk to it, also set `HQ_TELEGRAM_POLLING=true`. MyHQ then reads the bot's
messages by long polling (no inbound port, nothing exposed): `/pending`,
`/approve`, `/reject`, `/revise`, `/run`, `/status`, `/arm`, `/disarm`,
`/salle`, buttons on approval alerts, and a conversation with `claude -p`
configured in `<home>/assistant.json`. Polling is off by default because a bot can only
have one reader: switch off any other program that reads the same bot first.

## Stack

Next.js 16, TypeScript (strict), Tailwind, SQLite via `better-sqlite3`, zod, the
official MCP SDK, PixiJS for the floor (loaded on `/` only) and three.js for
the 3D parts joined to items (loaded only when one is shown). No ORM
and no UI library. It must run unchanged on Windows,
macOS and Linux, and it is meant to stay up as a service (pm2) on port 4242.

More in [docs/architecture.md](docs/architecture.md) and
[CLAUDE.md](CLAUDE.md) (working rules for Claude Code sessions in this repo).

## Getting started

Requirements: Node.js 22 or later, and the Claude Code CLI installed natively
and signed in (`claude` in your PATH).

```sh
npm install
npm run init                 # home, claude check, .env.local, database
npm run dev                  # http://127.0.0.1:4242
npm test                     # Node test runner, no network, no Claude run
```

`npm run init` asks a few questions (home directory, optional Telegram bot,
daily cap, port, time zone) and can be run again at any time: it keeps what
is already there. Answers can also be piped, one per line. Every variable is
documented in [.env.example](.env.example).

Routines stay off until you set `HQ_SCHEDULER=on` in `.env.local` and arm an
agent (the switch on its card, or `/arm <room>/<agent>`). The HTTP API is
described in [docs/api.md](docs/api.md). The raw output of each run is kept in
`<home>/data/runs/<run>.jsonl`.

## Trying the room without a real run

The floor (`/`) animates the agents from the real event stream. To see it move without
spending a run, `scripts/replay-fixture.ts` plays a recorded run (the files of
`test/fixtures/*.jsonl`) into a **throwaway** home, one event per second, and
a MyHQ pointed at that home streams it like a real one:

```sh
# terminal 1: prepares <tmp>/myhq-replay-home (a neutral room of three agents) and waits 8 seconds
npx tsx scripts/replay-fixture.ts test/fixtures/stream-json-onboarding.jsonl

# terminal 2: an app on another port, on that home, never on your real one
MYHQ_HOME=<the folder the script printed> HQ_TELEGRAM_POLLING=false HQ_TELEGRAM_BOT_TOKEN= HQ_TELEGRAM_CHAT_ID= npm run dev -- -p 4343
# then open http://127.0.0.1:4343/ before the wait is over
```

The onboarding fixture has reads and an `hq_submit` (the agent walks to your
desk and drops a folder in the tray), `stream-json-message.synthetic.jsonl`
an `hq_message` (a walk to a colleague's table, a synthetic file, see its first
line), `stream-json-auth-error.jsonl` a failed run (a question mark). Options:
`--agent <id>` (scout, writer or analyst by default; `onboarding` plays the
receptionist at the reception desk of the floor), `--agents <n>` (a floor of
2 to 12 offices), `--interval <ms>`, `--delay <s>`, `--home <dir>`. The script refuses a folder it did not create, so it never
writes into your real home, and it never starts `claude`.

## Running as a service

MyHQ is meant to stay up, not to live in a terminal. It runs under
[pm2](https://pm2.keymetrics.io/) with [ecosystem.config.cjs](ecosystem.config.cjs)
(`next start` on 127.0.0.1:4242).

```sh
npm install -g pm2
npm run build
pm2 start ecosystem.config.cjs
pm2 save                     # remember the process list for resurrect
```

From then on, closing the terminal does not stop the app. Useful commands:
`pm2 status`, `pm2 logs myhq`, `pm2 restart myhq`. After pulling new code:

```sh
npm install
npm run deploy
```

`npm run deploy` ([scripts/deploy.ts](scripts/deploy.ts), Node, same on Windows,
macOS and Linux) chains the steps below and fails loudly if one does not hold:

1. `npm run build` (`--skip-build` to reuse the last one);
2. waits until no run is in progress, as `npm run wait-idle` does
   (`--timeout <seconds>`, 1800 by default; the restart then waits for the runs
   still going, see below);
3. `pm2 restart myhq` (`pm2 start ecosystem.config.cjs` when pm2 does not know
   the app yet);
4. checks that the process that listens on the port is the one pm2 follows. A
   process that holds the port without being followed is an orphan of an earlier
   stop that never ended: if its command line is the `next start` of this very
   repository it is stopped and the app is started again; any other process on
   the port is left alone and the deployment fails;
5. prints the pid, the state in pm2 and the HTTP answer of the app.

Options: `--app` (name in pm2), `--port` (`HQ_PORT` from the environment or
`.env.local`, 4242 otherwise), `--ecosystem` (file). The manual way is still
`npm run wait-idle`, `npm run build`, `pm2 restart myhq`.

A restart never cuts a run on purpose: pm2 sends a `shutdown` message
(`shutdown_with_message` in `ecosystem.config.cjs`), MyHQ starts no new run,
waits up to `HQ_SHUTDOWN_GRACE_SECONDS` (90 s) for the runs in progress, then
interrupts the ones still going, whose tasks wake their agents again after the
restart. Then MyHQ closes its HTTP server and exits within a few seconds, whatever is
still pending (a stop that gets stuck is cut 15 s after the grace). pm2's `kill_timeout` (100 s) must stay above that grace. pm2 reads
these settings when the app is started from the file: after a change of
`ecosystem.config.cjs`, run `pm2 delete myhq`, `pm2 start ecosystem.config.cjs`
and `pm2 save` once (in a quiet moment, `npm run wait-idle` first). Check with
`pm2 status` that pm2 tracks the process that holds the port: two MyHQ on the
same home are refused at startup (`data/app.lock`), the second one only logs
`another MyHQ process (pid ...) runs this home`.

`npm run build` also writes a frozen copy of the HQ MCP server that every agent
run starts (`build/mcp/`, ignored by Git). Agents therefore run the code of the
last build, not whatever is in the repository folder at that moment (such as
uncommitted work). Without that copy (development) the runner uses the sources
and logs a warning.

### Restart at boot on Windows

pm2 has no startup hook on Windows: a scheduled task runs
`scripts/pm2-resurrect.ps1` when you log on. The script calls Node and pm2 by
their full paths, tries three times, and logs each attempt to
`%USERPROFILE%\.pm2\resurrect-task.log`. It also finds a pm2 installed from a
packaged (MSIX) app such as Claude Desktop, whose global npm installs land in
the app's redirected AppData and are invisible outside it. In PowerShell, from
the repository folder, once:

```powershell
$script = (Resolve-Path scripts\pm2-resurrect.ps1).Path
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$trigger.Delay = "PT30S"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit 0 -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName "MyHQ (pm2 resurrect)" -Action $action -Trigger $trigger -Settings $settings -Description "Restarts MyHQ at logon"
```

The task runs as your user, so agents find your Claude Code login and pm2 its
saved process list (`%USERPROFILE%\.pm2`). To start before anyone logs on, use
`New-ScheduledTaskTrigger -AtStartup` instead, and register the task with
`-User $env:USERNAME -Password <your password>` (run whether the user is logged
on or not). Test it with `Start-ScheduledTask "MyHQ (pm2 resurrect)"` then
`pm2 status`; remove it with `Unregister-ScheduledTask "MyHQ (pm2 resurrect)"`.

### Restart at boot on Linux

```sh
pm2 startup                  # prints a command to run once with sudo
pm2 save
```

## Access from your phone and your laptop (Tailscale)

MyHQ listens on `127.0.0.1` only, and that does not change. To read and
validate from your phone or your Mac, put the PC and your devices on a private
[Tailscale](https://tailscale.com/) network (a tailnet) and let Tailscale serve
the app over HTTPS on that network. Nothing is exposed to the Internet.

1. Install Tailscale on the PC and sign in.
2. Install it on the phone and on the Mac, and sign in with the **same
   account**. The three devices now see each other.
3. On the PC, publish the app on the tailnet:

   ```sh
   tailscale serve --bg 4242
   ```

   or, spelled out: `tailscale serve --bg --https=443 http://127.0.0.1:4242`.
   Tailscale answers on `https://<machine>.<tailnet>.ts.net` with its own
   certificates (enable HTTPS in the admin console if it asks) and forwards to
   the local app. Check it with `tailscale serve status`. If you changed
   `HQ_PORT`, use that port instead of 4242.
4. In `.env.local`, set the address the alerts will point to, then restart the
   service (`pm2 restart myhq --update-env`):

   ```sh
   HQ_PUBLIC_URL=https://<machine>.<tailnet>.ts.net
   ```

   Every Telegram alert about an item then ends with « Ouvrir : <url>/bureau#approval-<id> »,
   a failed run links to `/bureau#run-<id>`, and a brief or a summary ends with
   « Bureau : <url>/bureau ». The link opens the desk on that item: the right tab, the
   body open, the item highlighted for a moment. Without `HQ_PUBLIC_URL`,
   alerts are unchanged.
5. Open the address on the phone or the Mac (or follow a link of an alert).

The tailnet is the access control: only the devices signed in to your account
can reach the address, and MyHQ has no login of its own. Do not use
`tailscale funnel`, which would open it to the Internet. To undo, run
`tailscale serve reset` (and unset `HQ_PUBLIC_URL`).

## Why not the Agent SDK

Claude subscription terms allow using the unmodified Claude Code binary on a
personal plan, and driving it with `claude -p` stays inside that frame. Using
the Agent SDK with a subscription does not, so MyHQ never does.

## License

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 Romain Sanges.
