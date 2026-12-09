# APP2: See how this lab was built, all on Snowflake

| | |
|---|---|
| **Persona** | App Builder |
| **Time** | ~35 min |
| **Prerequisites** | Facilitator setup complete, including the lab content load (`setup/16_content.sql`): the prerequisite check below tells you. APP0 and APP1 recommended. Searching needs Cortex Search in your account. |

## Business question
> A bank's procedures, training and how-to videos sit in wikis, shared drives and video portals that nobody can search, and every update means a release. Can we show a client, using this lab as the example, a working app whose content, clips and search all live in Snowflake, governed by roles, updated from Git without a redeploy and answered by an assistant?

## What you'll build
- How an AI agent built this whole lab from plain-English requests, with no manual coding: the skills, tools and models it used
- A tour of how the Lab Companion you're reading was built with Cortex Code and runs inside this account, including the structured opening slides, facilitator and helper profiles, binary JPEG photos and thumbnails beside messages, one-account multi-user logins and lab databases, and the chat editor that uses AI_COMPLETE with versioned undo and reset.
- A plain-English architecture tour of the Lab Companion: the Next.js app on Snowflake App Runtime, Cortex Code prompts and skills, Snowflake procedures and tasks, live content in `BANKING_HOL.CONTENT`, attendee databases, `LAB.PEOPLE`, messages and governed roles.
- A look at the clip descriptions AI wrote by watching each video, and a description of your own
- Plain-English searches across every module, step and clip
- Cortex Search service `APPS.LAB_GUIDE_SEARCH` over your own copy of the lab content, with a tip of your own added to it
- Cortex Agent `AGENTS.LAB_GUIDE_AGENT` that answers "where do I click?" from the lab

## Steps
### Open Cortex Code
Where: Snowsight home page, the **Home / CoCo** toggle (top left) > **CoCo**
1. At the top left of Snowsight, switch the toggle from **Home** to **CoCo**.
2. Press **New session**.
Expect: the Cortex Code screen with a **How can I help?** box

### See how an AI agent built this lab
Media: app2_built_by_agent.html | Built by the Cortex Code agent from plain-English requests: no manual coding
**Built by an AI agent, not hand-coded.** The app, the setup scripts, the data, the checks, the clips and these diagrams were produced by the Cortex Code agent in the Cortex Code desktop app. A person set the direction and reviewed the results; the agent wrote, ran and fixed everything.
1. Read the figures across the top, then **How each change was made** from left to right.
- Everything in this lab was written by the Cortex Code agent in the Cortex Code desktop app: the app, the setup, the checks, the clips and these diagrams.
- A person asked, approved plans, tested in the browser and gave feedback. The agent wrote, ran, tested and fixed.
- **Project skills** are procedures the agent wrote for itself and follows every time, for example how to add a Fast-forward or record a clip.
**Tip:** lead with this with a client. The point isn't the lab, it's that one person who knows the business plus an agent can build a governed app inside Snowflake.

### Build your own way: get Cortex Code desktop
Where: your laptop (optional: you don't need it for the rest of this module)
1. Open the [Cortex Code desktop page](https://docs.snowflake.com/en/user-guide/cortex-code/cortex-code-desktop) and download the app for macOS or Windows.
2. Install it, open it and sign in to this account with your own user.
3. Press **Select Model** in the chat box to see the models your role can use, or leave it on **Auto**.
4. Switch the picker from **Agent** to **Plan**, ask for something small, and read the plan before you press **Build from Plan**.
Expect: a chat panel signed in to Snowflake, a model list with Claude, OpenAI GPT, Gemini and Grok models (whichever your role is granted), and a written plan with tasks before anything is built
- This is the same app that built this lab. Plan mode is how every large change here started.
- It needs the `SNOWFLAKE.CORTEX_USER` (or `CORTEX_AGENT_USER`) database role, which most accounts give everyone.
**Tip:** with a client, start in **Plan** and keep approvals on. It shows the agent proposing and the person deciding.

### See how the lab is put together
Media: app2_architecture.html | Built by an agent, kept in Git, the account builds itself, used through the Lab Companion
**How this lab is built and runs, all on Snowflake.** Built by the Cortex Code agent, kept in Git, and run inside the account it teaches in. Nothing is hosted anywhere else.
1. Read the diagram from left to right. Press **Open full size** to see it in its own tab.
- **Built by Cortex Code, kept in Git**: every module is a README; checks, Fast-forwards, clips and diagrams sit beside it, and one script turns them into a single content file.
- **The Lab Companion runs on Snowflake App Runtime**: the Next.js app reads live content from `BANKING_HOL.CONTENT`, calls Snowflake procedures and tasks, uses `AI_COMPLETE` for the slide editor and answers, and uses Cortex Search when it is available.
- **One account serves the room**: `HOL_ADMIN` runs facilitator tools; helpers use `HOL_HELPER`; each attendee gets a Snowflake login, role, personal `LAB_<USER>` database and optional notebook pool. Roles keep each person's work separate.
- **Slides are data, so editing them needs no redeploy**: an SE can export the deck, change it (and add their own images and videos) on a laptop with Cortex Code, check it against the Snowflake brand and projector rules, and push it back as a new version. The next time the slides open, they show the change.
- **Profiles and collaboration stay in Snowflake**: `LAB.PEOPLE` stores job titles and small binary JPEG photos, `MESSAGES` and presence power the helper console, and versioned `CONTENT.SLIDE_DECKS` stores editable opening slides with undo and reset.
- **The account builds itself**: one install links the repo, a background task graph loads data, builds the demo and reference models, and the app deploys itself.
**Tip:** this is the story to tell a client: Cortex Code builds the governed app, and Snowflake runs the data, AI, app and operational controls in one account.

### See how one account serves a whole room
Media: app2_multi_user.html | One account, one link: each attendee gets their own space, and helpers see who needs them
**One account, many attendees.** For a room or a hackathon: one Snowflake account, one Lab Companion link, and everyone's work kept apart. The facilitator chooses it the first time they sign in, or later in **Facilitator > Admin**.
1. Read the four numbered boxes, then **Inside the account** and **Helping a remote room**.
- The facilitator uploads a list once. Each attendee gets a sign-in, a role and a database of their own.
- The steps, checks and Fast-forward follow each attendee to their own database, so nobody overwrites anyone else.
- Helpers see where everyone is, take raised hands and message attendees, all inside the Lab Companion.
**Tip:** this is the hackathon story: one account to set up and pay for, instead of one per person, with the same governance.

### See how the lab scales to a big room
Media: app2_scale.html | A notebook pool per 100 attendees, ceilings set for the room, warm before each session, nothing left running after
**From one person to hundreds, in one account.** The same lab runs for a single attendee or a room of 300. Snowflake grows the compute as people arrive and shrinks it when they leave, so the bank pays for what runs, not for what might.
1. Read the **Four rules**, then **Notebook pools**, **A day in the lab** and **Everything else grows with the room**.
- Each Workspace notebook takes a whole node, so every 100 attendees get a notebook pool of their own, made automatically.
- Maximums are set for everyone who could come and only rise during the lab, so nobody's notebook is cut off; minimums stay at one node.
- Twenty minutes before each session the pools are warmed up, so the first notebooks don't wait. After the session the lab sleeps and attendees' apps are suspended.
- The facilitator sees all of it, and edits the sessions, in **Facilitator > Admin > Compute**.
**Tip:** this is the answer to "will it scale for our whole graduate intake?": the same design runs a regulator workshop for 20 or an internal hackathon for 300, with one account to govern and a bill that follows usage.

### Find what the lab is made of
```prompt
Show me how this hands-on lab is stored in Snowflake, in BANKING_HOL.CONTENT. Count the rows in MODULES, STEPS, CATCHUPS and MEDIA. List the 5 modules with the most steps (CODE, TITLE, PERSONA and the number of steps from STEPS). Count the files on the stage BANKING_HOL.CONTENT.MEDIA_STAGE with DIRECTORY(). Then read the procedure BANKING_HOL.CONTENT.LOAD_CONTENT(VARCHAR, BOOLEAN) with GET_DDL and explain in 5 short bullets what it does each time it runs. Only read: don't change anything in BANKING_HOL.CONTENT.
```
Expect: dozens of modules, a few hundred steps and one MEDIA row per clip, then bullets saying the procedure merges the content file from the Git repository, copies new clips, has AI describe changed clips and refreshes the search service
Check: app2_content_explored
- The modules you follow on this page are rows in `CONTENT.MODULES`, and each numbered step is a row in `CONTENT.STEPS`.
- Only what changed is rewritten, so a reload takes about a minute.

### See what AI saw in a clip
```prompt
Show FILE_NAME, STEP_TITLE and DESCRIPTION from BANKING_HOL.CONTENT.MEDIA where MODULE_CODE = 'DA3'. Then describe one clip yourself: run AI_COMPLETE with the model 'gemini-3.8-flash', the prompt 'In 3 short sentences, say what the user clicks, in order, and what is on screen at the end. Name the buttons and menus exactly.' and TO_FILE('@BANKING_HOL.CONTENT.MEDIA_STAGE', 'da3_map_h3.mp4'). Compare your description with the stored one.
```
Expect: descriptions of the DA3 map clicks (**Chart**, **Chart type**, **Map**, an H3 hexagon map), and your own description saying much the same thing
**Tip:** the model watches the video itself. Nobody wrote captions or transcripts for these clips.
- This is what makes the clips searchable: a search for "hexagon map" finds the clip by what it shows.

### Search the lab in plain English
```prompt
Use SNOWFLAKE.CORTEX.SEARCH_PREVIEW on BANKING_HOL.CONTENT.LAB_CONTENT_SEARCH to find the 5 results most like "where do I switch a map to H3 hexagons", returning SOURCE_TYPE, MODULE_CODE, STEP_NO, TITLE and MEDIA_FILE, filtered to AUDIENCE = 'attendee'. Then search for "build an agent that can search documents", filtered to SOURCE_TYPE = 'step'. Show both as tables.
```
Expect: the DA3 H3 clip at or near the top of the first search, and agent-building steps from AI1, AI3 or OPS1 in the second
1. Now press **Search the lab** at the top of this page (or press **/**).
2. Type the same question and open a result: it jumps to that step.
- The app's search box uses this same service. Facilitators also see answer keys in results; attendees don't.

### Build your own lab search
```prompt
Copy the attendee rows of BANKING_HOL.CONTENT.SEARCH_CHUNKS (AUDIENCE = 'attendee') into a new table BANKING_HOL.APPS.LAB_GUIDE_CHUNKS with CHUNK_ID, SOURCE_TYPE, MODULE_CODE, MODULE_TITLE, PERSONA, STEP_NO, TITLE, MEDIA_FILE and TEXT. Then create a Cortex Search service BANKING_HOL.APPS.LAB_GUIDE_SEARCH on TEXT over that table, with SOURCE_TYPE, MODULE_CODE and PERSONA as attributes, STEP_NO cast to text, warehouse BANKING_WH and a target lag of 1 hour. Show the service when it's ready.
```
Expect: the table with a few hundred rows and the service showing as active within a minute or two
Check: app2_search_service
- Your copy is yours to change. The lab's own content stays read-only.

### Add a tip and find it
```prompt
Add one row to BANKING_HOL.APPS.LAB_GUIDE_CHUNKS with CHUNK_ID 'note:1', SOURCE_TYPE 'note', MODULE_CODE 'APP2', TITLE 'My tip' and, as TEXT, a one-sentence tip of my own about using this lab with a client: "Open the executive demo before the client meeting so the story is ready". Refresh BANKING_HOL.APPS.LAB_GUIDE_SEARCH, then search it for "prepare for a client meeting" filtered to SOURCE_TYPE = 'note' and show the result.
```
Expect: your tip comes back from the search a few seconds after the refresh
Check: app2_note_indexed
**Tip:** this is the update story. New content lands in a table, the service picks it up, and nothing is redeployed. The Lab Companion's **Reload lab content** button does the same for the whole lab.

### Give the lab an assistant
```prompt
Create a Cortex Agent BANKING_HOL.AGENTS.LAB_GUIDE_AGENT with display name 'Lab Guide' and one cortex_search tool called LabGuide on BANKING_HOL.APPS.LAB_GUIDE_SEARCH (id column CHUNK_ID, title column TITLE, up to 6 results). Instructions: answer questions about this hands-on lab from the search results only; say which module and step to open (for example DA3 step 4) and what to click, in a few short lines; if the results don't answer it, say so. Then show the agent.
```
Check: app2_agent
1. In Snowsight, open **AI > Agent Studio**.
2. Open **Lab Guide** and select the **Preview** tab.
3. Ask: **How do I turn a notebook result into a map of hexagons, and what do I click?**
Expect: `LAB_GUIDE_AGENT` in `BANKING_HOL.AGENTS`, and in Preview numbered clicks (**Chart**, **Chart type: Map**, **Geo type: H3**) naming DA3, with the search results it used
**Tip:** if the results don't cover a question, the agent says so rather than guessing. That's the behaviour to show a client.

### Read the app's own code
Where: **Projects > Workspaces**, the **banking-hol-pack** workspace, Cortex Code sidebar
```prompt
In this workspace, read lab-companion/lib/live-content.ts, lab-companion/app/api/media/[file]/route.ts and lab-companion/lib/content-search.ts. Explain in plain English, for a business audience, how the Lab Companion reads its modules from BANKING_HOL.CONTENT, plays clips from the stage, searches the content, and what it does if the content can't be read. Keep it to 6 bullets. Don't change any files.
```
Expect: bullets saying the app bundles no content: it reads modules and checks from the content tables (or the account's copy of the repo), streams clips from the stage through its own address and searches with Cortex Search, or keywords when that isn't available
**Important:** go back to **Home** first. Workspaces isn't on the CoCo side.
- Cortex Code wrote this code from prompts like the ones in this lab. It runs on Snowflake App Runtime in this account.

## Check your work
`BANKING_HOL.APPS.LAB_GUIDE_SEARCH` returns your own tip, and `BANKING_HOL.AGENTS.LAB_GUIDE_AGENT` answers questions about the lab from it.

## In your bank
The same pattern serves procedures, policies, product guides and training videos. Keep the source in Git or a document library, load it into Snowflake, let AI describe the videos and images, and search or ask it under the same roles as the rest of the bank's data. Updates are a reload, not a release, and nothing leaves the account.
