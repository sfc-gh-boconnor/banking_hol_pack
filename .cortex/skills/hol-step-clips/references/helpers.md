# Recorder helpers

All in `media/`. `lib.mjs` opens the browser and highlights; `snowsight.mjs` has single UI steps; `flows.mjs` has whole-clip `run` functions built from them. Each step highlights what it clicks, so it works after `mark()` (on camera) or before it (silent setup).

## Steps (`snowsight.mjs`)

| Step | What it does |
| --- | --- |
| `switchTo(page, "Home" \| "CoCo")` | Home/CoCo toggle; closes the CoCo preview pop-up |
| `navTo(page, group, item?)` | Left nav group > flyout item (e.g. `"Monitoring", "Spark"`); skips the one-off "New updates" tour |
| `openWorkspace(page, name, { fresh })` | Workspaces > picker; `fresh: true` goes to My Workspace |
| `closeAllTabs(page)` | Close every editor tab (setup) |
| `closeFolder` / `openFile` / `openNotebook` | File tree: collapse a folder, open a file, open a starter notebook |
| `workspaceAdd(page, entry)` | `+ Add new` > Agent / Streamlit App / Semantic view / Dashboard / ... |
| `nameNewFile(page, base)` | Type the base name into the rename box a new file opens with |
| `deleteFiles(page, prefix)` | Delete top-level Workspace files by name prefix (setup/cleanup) |
| `createNotebookService(page, opts)` | Service dropdown > Create new service > pool, idle, integration; cancels |
| `pickOption` / `pickMulti` | Single and multi-select form dropdowns |
| `pasteIntoCocoSidebar(page, prompt, { newChat })` | Cortex Code panel > New chat (or the open chat with `newChat: false`) > paste |
| `selectWarehouse(page, wh?)` | "Select warehouse" (or a stale warehouse chip) > BANKING_WH |
| `openListItem(page, text)` | Click a row in a list grid by its name |
| `openTab(page, name)` | Click a tab on an object page |
| `fillChat(page, text)` | Fill the last visible chat box (textarea or contenteditable), not sent |

## Flows (`flows.mjs`)

| Flow | Clip it makes |
| --- | --- |
| `promptOf(moduleDir, stepTitle, n?)` | The n-th ```prompt block under a README step (use for every pasted prompt) |
| `cocoSessionRun(prompt)` | CoCo tab > New session > paste into "How can I help?" |
| `cocoAutomationsRun()` | CoCo tab > Automations |
| `workspaceAddRun(entry, { workspace, after, prompt, sameChat })` | Workspace > + Add new > entry, optional after-step, optional sidebar prompt |
| `createAgentRun(fileBase, brief)` | + Add new > Agent > name > Create with CoCo > paste brief into its chat |
| `navRun(group, item, { warehouse, before, tree, open, tab, chat, then })` | Any nav page: warehouse, Catalog tree path, list row, tabs, chat |
| `agentChatRun(display, question)` / `agentTabRun(display, tab)` | Agent Studio > agent > Preview chat / any tab (closes the readiness tour) |
| `coworkRun(agent, question, { deepResearch })` | CoWork > pick agent > optional + > Deep Research > question (record with `--cowork`) |
| `dashboardShareRun(fileBase)` | Open a dashboard > Publish artifact > add role > highlight, close |
| `coworkArtifactRun(title, question)` | CoWork > Artifacts > title > fill a follow-up question (record with `--cowork`) |
| `nextjsAppRun({ file, prompt, button, show })` | APP1: My Workspace > `fraud_investigator` > file > paste a step prompt and/or highlight Preview/Deploy, then `show(previewFrame, page)` the result fullscreen in the running preview (reads only). Setup opens the preview before `mark()`. Per-step `show` helpers: `scripts/app1_shared.mjs` |
| `notebookServiceRun(name)` (`notebook_service.mjs`) | Open a starter notebook > create its service; cancels |

After-steps for `navRun` / `workspaceAddRun`: `nameAfter(base)`, `dashboardAfter(base)`, `streamlitForm(title)`, `analystDatabase`, `analystOpenDialog`, `compareRuns`, `marketplaceSearch(text)`.

## Apps built off camera (finish point)

Clips never press Send or Deploy, so a step whose result is an app needs that app built first, the way an attendee would:
- `media/build_app1_ws.mjs` drives the real Workspace: `create`, `prompt "<step title>" [--new]` (sends the README prompt, approves, waits), `reply "<text>"` (a follow-up fix), `preview`, `case`, `deploy`, `look`, `remove`. Logs to `/tmp/app1ws.log`, screens to `/tmp/app1ws_*`.
- This also tests the prompts as written: fix the README when a prompt fails, not just the build.
- A deployed App Runtime app has its own sign-in: `node login.mjs --url <app url>` once per profile.

## Writing a new flow

- Keep it parameterised by the module's object (file name, agent, prompt), so each module's clip is a one-liner.
- Do resets before `mark()`; put only the attendee's clicks after it.
- End on the screen the step describes, then let `record.mjs` hold it for 1.2 s.
- Make optional UI tolerant: check `isVisible()` before closing a pop-up or picking a remembered value, so the same flow works on first and later runs.
