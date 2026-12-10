# Checklist: every file a new module touches

| Area | File | What |
|---|---|---|
| Module | `vignettes/<prefix><n>_<slug>/README.md` | `# CODE: Title`, metadata table, sections, steps (`sync-content.mjs` documents the step grammar in its header comments) |
| Module | `vignettes/<prefix><n>_<slug>/<code>.sql` | Answer key, standalone `BANKING_HOL` form |
| Workspace | `vignettes/<prefix><n>_<slug>/` helper files, `notebooks/` | Copied into the shared lab Workspace by the workspace reset (`11_lab_data_loader.sql`, `14_workspace.sql`) |
| Marketplace data | `setup/00_admin_provision.sql` | `SYSTEM$ACCEPT_LEGAL_TERMS` plus `CREATE DATABASE ... FROM LISTING` plus `GRANT IMPORTED PRIVILEGES ... TO ROLE HOL_PARTICIPANT` (same pattern as `SNOWFLAKE_DOCS_CKE`) |
| New prefix | `lab-companion/scripts/sync-content.mjs`, `guide/build_guide.py` | `ORDER` and `PERSONA_OF`; the guide's own `order` list |
| Data | `data/<area>/` | Seed files (small) |
| Data | `setup/NN_<area>_seed.sql` | Idempotent loader |
| Data | `setup/11_lab_data_loader.sql` | Step row in `LOAD_LAB_DATA` (scope `ALL,PROVISION`) |
| Checks | `lab-companion/lib/checks.ts` | `CHECKS["CODE"]`, `PREREQS["CODE"]` |
| Pathways | `core/pathways.json` | Add the code; or a new pathway `{ blurb, modules }` |
| Pathways | `pathways/README.md` | Agenda prose |
| Business type | `lab-companion/lib/use-cases.ts` | `BUSINESS` set |
| Business type | `lab-companion/lib/content.ts` | Business union; `demo.tour` type |
| Business type | `lab-companion/lib/regulations.ts` | Business key and its regulations |
| Business type | `lab-companion/lib/data-map.ts` | Business tags for data products |
| Use cases | `lab-companion/lib/use-cases.json` | At least one per new business |
| Multi-user | `lab-companion/lib/lab-scope.ts` | `BUILD_SCHEMAS`, `SHARED_OBJECTS`, `SHARED_MODULES` |
| Multi-user | `setup/17_multi_user.sql` | Per-user creation of any new build schema |
| Multi-user | `lab-companion/__tests__/lib/lab-scope.test.ts` | Update with scope changes |
| Catch-up | `setup/catchup/<name>.sql`, `setup/catchup/catchups.json`, `setup/11b_catchup_runner.sql` | Script, entry, allow-list |
| Architecture | `core/architecture.json`, `core/C2_data_product_tour.md` | Lane and talking points |
| Media | `media/clips/`, `lab-companion/components/lab/explainers.tsx` | Only if steps use `Media:` or `Explainer:` |

Validators:
- `node lab-companion/scripts/sync-content.mjs`;
- `npx tsc --noEmit`, then `npx vitest run`. Among the vitest suites, `content.test.ts` checks that modules are led by prompts and that check ids are real;
- `python3 guide/build_guide.py`.
