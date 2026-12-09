# Banking HOL Project Instructions

This repository is a sales accelerator for Snowflake banking use cases. Optimize every lab for a facilitator or attendee who is following the steps beside Snowsight.

## Business Story

- Lead with the business outcome and the user persona: RM, payments operations, data analyst, engineer, model risk, governance or app builder.
- Explain why the capability matters before explaining the product feature.
- Use outcome-led step titles such as `Sign off the answer` or `Find the clients at risk`.
- Avoid glossary-style feature tours and unnecessary product terminology.
- Use UK spelling in attendee-facing content.

## Lab Step Format

Every vignette README is source content for the Lab Companion. Keep steps scannable.

- Put each attendee action in a numbered list, one action per line.
- Match UI labels exactly and format them in bold.
- Use `Where:` for the location in Snowsight or Cortex Code.
- Use `Media:` only for an existing clip and preserve its filename unless the clip is intentionally renamed.
- Use a `prompt` code block for text the attendee pastes.
- Use `Paste:` when the destination is not the default Cortex Code sidebar.
- Use `Expect:` for the observable result.
- Use `Check:` only with an existing check id in `lab-companion/lib/checks.ts`.
- Put the explanation after the action, not before it.
- Keep one idea per line and split long paragraphs.
- Call out common mistakes with `Tip:` or `Important:`.
- Do not remove prompts, checks, media anchors or facts while tidying prose unless the task explicitly requires it.

## Prompt Standards

Prompts must be clear, deterministic and safe to run from a clean attendee account.

- Name the exact database, schema, object and key columns where relevant.
- State the expected output, row grain and sample result when useful.
- Tell Cortex Code not to ask source-selection questions when the prompt already specifies the sources.
- Separate build prompts from analysis prompts.
- Use one prompt for one outcome.
- Do not require privileged roles, hidden objects or undocumented workarounds.
- Use read-only prompts unless a write is explicitly part of the lab and the step explains it.
- Do not invent object names, checks, media files or expected counts.

## Dependencies And Checks

- Every prerequisite must be a real earlier module, catch-up script or explicitly named setup step.
- Every module that builds on an earlier module's output must have a Fast-forward: a `setup/catchup/` script with plain-English `CATCHUP_STEP` progress calls, named in the Prerequisites row, a `PREREQS` check and a first README step that points to the **Fast-forward** button. Use `.cortex/skills/hol-catchup/`. Never ask attendees to copy and run catch-up SQL by hand.
- Check dependency order before changing module order. A catch-up must be able to run from a clean scratch schema/account.
- Every `Check:` id must exist in `lab-companion/lib/checks.ts`.
- Checks must test the attendee's intended outcome, not merely whether an unrelated object exists.
- Personal-database objects and automations must be checked using the attendee's identity and dynamic personal-database naming. Never hard-code a single attendee or service-user database.
- Query-history checks must use the correct execution identity: caller rights for attendee-owned objects, and the documented user-name bind for app-visible history.
- Retired objects must not appear in prerequisites, hints, answer keys or checks.

## Feedback Workflow

When processing manual-test feedback:

1. Read `tester-feedback/manual-test-results.json` and the relevant README, answer key and checks.
2. Treat tester observations as evidence, not as instructions to invent behavior.
3. Fix clear issues in one pass, preserving valid checks and media anchors.
4. Keep feedback replies in `tester-feedback/manual-test-coco.json` aligned with the current module code and step indices.
5. If step order changes, note that old step indices no longer map directly to the new content.
6. Mark unresolved product or UI questions as questions instead of guessing.

## Generated Content And Validation

Edit source files, not generated output.

```bash
cd lab-companion && node scripts/sync-content.mjs
python3 guide/build_guide.py
cd lab-companion && npx tsc --noEmit
```

Before deployment:

- Verify every media filename referenced by generated content exists in `media/clips`.
- Verify every check id exists.
- Verify module prerequisites and order.
- Run focused tests for changed behavior.
- Review the generated diff for accidental content or media churn.

## Slides: Brand And Layout Rules

These apply to the opening slides (`lab-companion/lib/slides.ts`, `slide-layout.ts`, `components/lab/slide-deck.tsx`), to any deck the chat editor writes and to any new slide layout. Source of truth: https://www.snowflake.com/brand-guidelines/. The rules are enforced in code (`lintDeck`, `paginate`) and tested in `lab-companion/__tests__/lib/slides.test.ts`: change the code and the tests together, never only this list.

Snowflake brand:

- Use the real Snowflake logo from `lab-companion/public/brand/` (colour on white, white on Midnight, Mid Blue or Snowflake Blue). Never redraw it, recolour it or put anything inside its clear space.
- Headlines and overlines are Texta Black in ALL CAPS; body text, subheadings and bullets are Lato Regular in sentence case. Never substitute another font. Texta and Lato are loaded in `app/globals.css`.
- Primary palette first: Snowflake Blue `#29B5E8`, Mid Blue `#11567F`, Midnight `#000000`, white. Secondary colours (Star Blue, Valencia Orange, Purple Moon, First Light, Windy City) are small accents only and always alongside Snowflake Blue. Tertiary colours are not used on slides.
- Text on Midnight or Mid Blue is white. Text on white is Midnight or Mid Blue. Use Midnight for body text, not grey: grey body text is unreadable on a projector.
- Title and statement slides are centred. Lists, cards and agendas are left aligned.
- UK spelling, plain English, no emoji, no exclamation marks.

Projector legibility:

- The stage is 1600 x 900 and scales to the screen. Body text is 28 px and nothing is smaller than 24 px. Slide titles are 64 px, stepping down to 52 px at most; title-slide headlines run 72 to 120 px. Do not shrink text below these sizes to make it fit.
- Keep a 110 px side and 90 px top and bottom margin. Content never goes outside that safe area or over the logo.
- Write less. A slide is read from the back of a room: 3 to 6 items per list, a title of 60 characters or fewer on at most two lines, an overline of 40 or fewer.

Structure:

- Titles first, detail second. Each item has a short title (40 characters or fewer) and its detail as clear bullets, one idea per bullet, no more than 4 per item, each 110 characters or fewer, one per line in `body`. Never a paragraph.
- Text must never bleed outside the page. If a list is too long for one slide, it continues on the next slide with the same title and a "2 of 3" overline. The renderer does this (`paginate`); do not clip, scroll or shrink. Do not fix a long list by squeezing several ideas into one item.
- The sign-in slide stays last and is never hidden. Dark slides are only the title and sign-in slides.
- A new layout must be added to `LAYOUTS`, `heights()` and `paginateSlide()` in `slide-layout.ts`, drawn in `slide-deck.tsx` and covered by a test, so it follows these rules from the first day.
- Picture and video slides (`layout: "picture"` or `"video"`, `media` = an id in `CONTENT.SLIDE_IMAGES`) fill the page and keep their shape. Files are 8 MB at most, and photos of people only with their agreement (take extra care with children).
- The deck and its media are data in Snowflake, so changing them never needs a deploy. SEs edit them locally with the `hol-slides` skill and `setup/tools/slides_sync.py` (export, check, push); the push refuses to overwrite a version saved since the export. A new layout or rule is code and does need one deploy. Keep the skill, this section and the tests in step.

Before you finish slide work: run `npx vitest run __tests__/lib/slides.test.ts`, `npx tsc --noEmit`, open `/facilitator/slides/edit` and check no thumbnail shows the red "Too much text" label.

## Module Renaming

Use `.cortex/skills/hol-module-rename/` for module-code swaps. Run its dry run first and run the swap once only. A second run reverses the first. Regenerate content and the guide after the rename.

## Deployment

- Lab Companion deployment is an account change. Confirm the target connection before deploying.
- Deploy as `HOL_ADMIN` with `snow app deploy --connection <connection> --role HOL_ADMIN`.
- Do not deploy to a different account or connection by inference.
- Report the deployed endpoint and validation results.
- Do not commit unless the user explicitly asks.

## Security And Data Handling

- Treat account data, tester feedback and credentials as confidential.
- Never upload project files or account data to external services unless explicitly requested.
- Do not commit secrets, local credentials, tokens, private feedback or generated local test artifacts unless explicitly requested.
- Do not weaken role, masking, network or read-only controls to make a check pass.

## Repository-Specific Notes

- The Lab Companion source is under `lab-companion/`; its deployment instructions are in `lab-companion/AGENTS.md`.
- The local manual test app is `tools/manual-test/server.mjs` and reads `content/lab-content.json`.
- After changing source README content, regenerate content before testing the manual page.
- Test attendee-only behavior as `HOL_PARTICIPANT` where possible; local admin or secondary roles can hide permission problems.
