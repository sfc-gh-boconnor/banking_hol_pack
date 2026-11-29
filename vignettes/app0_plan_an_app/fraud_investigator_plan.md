# Fraud investigator app: plan

A ready-made version of the plan attendees write with Cortex Code in APP0 ("Plan the app"). Use it in APP1 if you skipped APP0.

## Who uses it
- Fraud investigators working through outside name mentions: police reports, other banks' mule referrals, dispute forms and our watchlist.
- Restricted investigators, who can work the queue but not read case notes.

## Screens
1. **Queue:** mentions by suggested decision (To review, Suggested match, No match), undecided first, with a "fraud history" tag.
2. **Case view:** the name as written against our best candidate (date of birth, town, name similarity), the match score and the candidate's fraud cases.
3. **Map:** the mention's town, the candidate's home, their branch and its drive-time catchment.
4. **Network:** who the candidate is linked to (mule accounts, devices, cases, SARs, scam victims nearby).
5. **Evidence:** case notes, SARs and complaints, with an AI summary.
6. **Ask:** plain-English questions about cases, losses and the queue.

## Actions
- Confirm match, Not our customer, Escalate, with an optional note.
- Saved to `BANKING_HOL.APPS.MATCH_DECISIONS` with the investigator's name and the time.

## Data
| Screen | Data |
|---|---|
| Queue, case | `APPS.FRAUD_REVIEW_QUEUE`, `RAW_DATA.RB_FRAUD_CASES` |
| Map | `APPS.CASE_LOCATIONS`, `RETAIL.BRANCH_ISOCHRONES` |
| Network | `APPS.FRAUD_NETWORK_NODES`, `FRAUD_NETWORK_EDGES` |
| Evidence | `APPS.CASE_EVIDENCE` |
| Ask | `APPS.SV_FRAUD_INVESTIGATIONS` |

## Who sees what
- The queue, map and network run as the app: every investigator sees the same.
- Evidence and Ask answers run as the person using the app, so masking hides case notes from restricted investigators.
- Decisions are saved by the app but record the person who made them.

## Remember
A name match is a lead, not a fact: the investigator decides.
