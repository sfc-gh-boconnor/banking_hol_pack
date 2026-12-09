---
name: hol-team-poster
description: "Make, theme or troubleshoot the Lab Companion's Team poster (Facilitator > Admin > Team > Team poster, also in the slide editor): a humorous poster of the facilitator and helpers drawn in the browser from their profile photos, with AI-written captions, added to the opening slides or downloaded as a PNG. Use when a facilitator wants a poster, when captions or photos look wrong, or when adding a new poster theme."
---

# Banking HOL: the Team poster

A light-hearted poster of the people running the lab, for the opening slides. It is drawn **in the browser** on a canvas from the profile photos in `BANKING_HOL.LAB.PEOPLE`; only names, job titles and roles go to the model, **never the photos**.

## Where things live

| What | Where |
|---|---|
| Button and dialog | `lab-companion/components/lab/team-poster.tsx` (`TeamPosterButton`, `TeamPosterDialog`) |
| Themes, prompt, reply parsing, fallback text | `lib/team-poster-text.ts` (`posterPrompt`, `parsePosterReply`, `defaultPosterText`) |
| Drawing (canvas, fonts, logo, initials) | `lib/team-poster-draw.ts` (`drawPoster`, `loadPosterFonts`, `POSTER_W`, `POSTER_H`) |
| Captions route | `app/api/slides/poster-text/route.ts` (uses `askSlidesModel` from `lib/slides-edit.ts`) |
| Saving as a slide | `/api/slides/images` then `/api/slides` `SET` |

## Making one (facilitator)

1. In **Facilitator > Admin > Team**, give each person a photo, name and job title, and tick **Show on slides**. Only people ticked appear: that is their consent to being on screen.
2. Select **Team poster** (in Team, or in the slide editor header).
3. Tick **Who is on it**, pick a **Theme**, then **Write the jokes with AI**.
4. Edit any line: the title lines, the line under the title, the bottom line, and each person's role and joke. Keep jokes kind and about the job, never about looks.
5. **Add to the opening slides** puts it before the sign-in slide as a picture slide (id `poster`, replacing an earlier poster). **Download PNG** saves a copy, which `hol-slides` can push as a local file.

Themes: `heist` (The data vault heist), `movie` (Now showing: the lab), `quiz` (Quiz show: who wants to be a data hero).

## Troubleshooting

- **Someone is missing:** they are not ticked **Show on slides**, or they are not a facilitator or helper. The route looks people up on the server and ignores anyone else.
- **Initials instead of a photo:** no photo saved. Add one in Team (photos are cropped to 256 px JPEG on the device).
- **Captions are generic:** the model call failed and `defaultPosterText` was used. Check `AI_COMPLETE` with the slides model (see `hol-slide-editor`), then press **Write the jokes with AI** again.
- **Wrong font in the PNG:** fonts load before drawing; if Texta or Lato failed to load, reload the page and try again.

## Adding a theme (needs a deploy)

1. Add the theme id, name, prompt flavour and default lines in `lib/team-poster-text.ts`, and its colours or decoration in `lib/team-poster-draw.ts`. Brand: Snowflake Blue, Mid Blue, Midnight and white first; no emoji; UK spelling.
2. Test `parsePosterReply` and `defaultPosterText` for the new theme, then `npx tsc --noEmit`.
3. **STOP:** confirm the connection before deploying.

## Privacy

Photos never leave the browser except to the lab's own Snowflake account. Do not send photos or names to any outside image or text service unless the user explicitly names it and asks.
