# GOV6: Agree what the bank means with Business Ontology

| | |
|---|---|
| **Persona** | Governance / Data owner |
| **Time** | ~50 min |
| **Prerequisites** | DA2 (`SV_CLIENT_360`), or press **Fast-forward** on this page, which runs `setup/catchup/client_360.sql` |
| **Optional** | Business Ontology is in preview and is switched on per account. If step 3 says you can't create a Domain, skip this module and ask your facilitator to enable it |

## Business question
> Ask three teams for last month's payment success rate, or how many of our customers are vulnerable, and you get three answers. Every agent and report we build inherits that confusion. Can we agree each term once, say which data implements it and make every agent use the approved meaning?

## What you'll build
- A Business Ontology Domain, `Retail Bank <YOUR USER>`, that holds your bank's agreed vocabulary
- Seven approved definitions: three entities, one term, one dimension and two metrics, each with synonyms and a plain-English rule
- Five relationships between them, and links from each definition to the table, column or semantic view that implements it
- A proposed change to a definition that is held for approval, then turned down, so the approved meaning never moves

## Steps
### Check the semantic view is in place
Where: this page
Business Ontology links definitions to the objects that calculate them, so `SV_CLIENT_360` from DA2 needs to exist first.

1. In the Lab Companion, find the **Fast-forward** card on this module page.
2. Press **Fast-forward** if you didn't do DA2.
3. Wait for the green tick, then press **Check prerequisites**.

Expect: the prerequisite shows a green tick for `SV_CLIENT_360`.

### See the bank disagree with itself
Where: the Cortex Code sidebar
Before you agree any definitions, see why they are needed. This prompt asks the same two questions of two different sources.

```prompt
Using role HOL_PARTICIPANT and warehouse BANKING_WH, run read-only queries and return one table with the columns question, source and value. Don't ask me which sources to use. (1) Payment success rate as a percentage: first from semantic view BANKING_HOL.ANALYTICS.SV_CLIENT_360 using metric payments.success_rate_pct, then from semantic view BANKING_HOL.AUDIT_PACK.SV_PAYMENTS_AUDIT using metric success_rate. (2) Vulnerable customers in BANKING_HOL.RAW_DATA.RB_CUSTOMERS: first the count where VULNERABLE_FLAG is true, then the count where DIGITAL_ACTIVE is false, which is how another team might count them. Then explain in two sentences why a bank can end up with two answers to the same question.
```
Expect: two payment success rates that disagree (95.9 and 99.1 per cent) and two vulnerable-customer counts that disagree (3,646 and 5,665). Both teams used real data and neither is wrong by its own rule. The rules are different, and nobody has said which one the bank means.

### Create your bank's home for definitions
Where: the Cortex Code sidebar
Everyone on the lab shares one role, so your Domain name includes your user name to keep yours apart. A Domain is the owned, governed container for one area of business vocabulary.

```prompt
Using the Snowflake Business Ontology SYSTEM$ functions, create a Domain named "Retail Bank " followed by my Snowflake user name in capitals, with every character that is not a letter, a digit or an underscore replaced by an underscore (for example Retail Bank BECKY_OCONNOR). Use the description "Agreed vocabulary for our retail and corporate bank: who our customers are, which of them are vulnerable and how we measure payments and attrition." Then read the Domain back and show me its name and ID. Don't ask me any questions.
```
Expect: a Domain named `Retail Bank` followed by your user name.
**Important:** if the answer says you can't create a Domain, Business Ontology isn't switched on for this account or your role. Ask your facilitator, or skip this module.
Check: gov6_domain

### Draft the bank's key definitions
Where: the Cortex Code sidebar
A new definition starts as a draft. It isn't served to any agent until someone with authority approves it. That gap is the control.

```prompt
In my "Retail Bank" Business Ontology Domain, draft these seven nodes with SYSTEM$DRAFT_ONTOLOGY_TERM, using sourceType MANUAL. Don't approve them. Don't ask me any questions.
1. Retail Customer, kind ENTITY, synonyms Customer, Personal customer, Account holder. Definition: An individual who holds at least one personal account with the bank, recorded in BANKING_HOL.RAW_DATA.RB_CUSTOMERS. A corporate client is not a retail customer.
2. Corporate Client, kind ENTITY, synonyms Client, Business customer. Definition: A business that banks with us and is looked after by a relationship manager, recorded as a client in semantic view BANKING_HOL.ANALYTICS.SV_CLIENT_360.
3. Payment, kind ENTITY, synonyms Corporate payment. Definition: A single instruction to move money from a corporate client's account through a payment scheme. Its status is COMPLETED, PENDING, FAILED or RETURNED.
4. Vulnerable Customer, kind TERM, synonyms Customer in vulnerable circumstances, Vulnerable client. Definition: A retail customer who, because of their personal circumstances, is especially likely to be harmed. The bank's register is RB_CUSTOMERS.VULNERABLE_FLAG: customers aged 75 or over, long-term sick, or low-income lone parents, plus others colleagues have identified. Not being digitally active does not by itself make a customer vulnerable.
5. Customer Segment, kind DIMENSION, synonyms Segment, Customer group. Definition: How the bank groups retail customers: YOUNG_ADULT (under 25), MASS_AFFLUENT (income of 50,000 pounds or more), PREMIER (income of 100,000 pounds or more) and MASS (everyone else). It is not the same as a customer value segment.
6. Attrition Rate, kind METRIC, synonyms Churn rate, Customer attrition. Definition: The share of retail customers who closed their relationship with the bank in the last 12 months. Formula COUNT_IF(churned) / COUNT(*), formulaSource BANKING_HOL.RAW_DATA.RB_CUSTOMERS. The 3-month probability from the attrition model is a different measure and must not be called Attrition Rate.
7. Payment Success Rate, kind METRIC, synonyms Success rate, Payment completion rate. Definition: The share of corporate payments that reached COMPLETED. Payments that are PENDING or RETURNED are not successes. Formula COUNT_IF(status = 'COMPLETED') / COUNT(*), formulaSource BANKING_HOL.RAW_DATA.PAYMENTS.
Then list the seven drafts with their kind and state.
```
Expect: seven drafts, each in state DRAFT. Nothing is live yet.
**Tip:** the definitions answer the disagreement in step 2 in plain words. "Vulnerable Customer" is the register, not everyone who is offline, and "Payment Success Rate" counts only COMPLETED payments.

### Approve them as the data owner
Where: the Cortex Code sidebar
Approval is a separate decision from drafting. In a real bank the person who approves is the accountable owner, not the person who typed the draft.

```prompt
Approve the seven drafted nodes in my "Retail Bank" Business Ontology Domain, using their IDs, then read the Domain back and list every node with its kind and status. Don't ask me any questions.
```
Expect: seven nodes with status ACTIVE: three ENTITY, one TERM, one DIMENSION and two METRIC.
Check: gov6_terms

### Show how the definitions relate
Where: the Cortex Code sidebar
A glossary lists words. An ontology also says how they connect, so an agent knows that a segment classifies customers and a success rate measures payments.

```prompt
In my "Retail Bank" Business Ontology Domain, draft these five relationships with SYSTEM$DRAFT_ONTOLOGY_RELATIONSHIP, using Domain-qualified node names and sourceType MANUAL, then approve all five with SYSTEM$APPROVE_ONTOLOGY_RELATIONSHIP. Don't ask me any questions. (1) Customer Segment CLASSIFIES Retail Customer. (2) Retail Customer HAS_VARIANT Vulnerable Customer. (3) Attrition Rate MEASURES Retail Customer. (4) Payment Success Rate MEASURES Payment. (5) Corporate Client CUSTOM with the label "makes" to Payment. Then read the graph for my Domain and describe it in one sentence per relationship.
```
Expect: five approved relationships, each described as a sentence such as "Customer Segment classifies Retail Customer".
Check: gov6_relationships

### Link each definition to the data that implements it
Where: the Cortex Code sidebar
The definition says what a term means. The link says where to find it, so a person or an agent can follow a term to the data.

```prompt
In my "Retail Bank" Business Ontology Domain, link each node to its implementation with SYSTEM$CREATE_ONTOLOGY_ASSOCIATION, using Domain-qualified node names. Don't ask me any questions. Retail Customer to table BANKING_HOL.RAW_DATA.RB_CUSTOMERS (role DESCRIBES). Vulnerable Customer to column VULNERABLE_FLAG of that table, Customer Segment to column SEGMENT, Attrition Rate to column CHURNED (all role DESCRIBES). Payment to table BANKING_HOL.RAW_DATA.PAYMENTS (role DESCRIBES). Corporate Client to semantic view BANKING_HOL.ANALYTICS.SV_CLIENT_360 (role RELATED_SEMANTIC_VIEW). Payment Success Rate to metric SUCCESS_RATE_PCT on logical table PAYMENTS of that semantic view (role RELATED_SEMANTIC_VIEW). Then list every link with the node it belongs to.
```
Expect: seven links. `Payment Success Rate` points at the `SUCCESS_RATE_PCT` metric in `SV_CLIENT_360`, the one that counts only COMPLETED payments.
Check: gov6_linked

### See it in Snowsight
Where: Snowsight, the Business Ontology page, then your `Retail Bank` Domain
The same definitions are visible to people without any SQL.

1. Open your Domain.
2. Select **Payment Success Rate**.
3. Follow its link to `SV_CLIENT_360`.

Expect: the definition with its synonyms and formula, the related nodes, and the semantic view metric that calculates it.

### Ask a question the bank agrees on
Where: the Cortex Code sidebar
Now an agent can work from the approved meaning instead of guessing. Only approved definitions are served, so it can't pick between competing ones.

```prompt
Read the approved definitions in my "Retail Bank" Business Ontology Domain with SYSTEM$GET_ONTOLOGY_TERM_LIST and SYSTEM$GET_ONTOLOGY_GRAPH. Then, using only those definitions and the objects they link to, answer these questions with read-only queries as role HOL_PARTICIPANT on warehouse BANKING_WH: (1) What is our attrition rate, and how many retail customers are in each customer segment? (2) How many vulnerable customers do we have? (3) What is our payment success rate? For each answer name the definition you used and the table, column or semantic view it came from. Don't ask me which sources to use.
```
Expect: an attrition rate of about 9.0 per cent from `RB_CUSTOMERS.CHURNED`, segments of MASS 15,543, YOUNG_ADULT 2,429, MASS_AFFLUENT 1,759 and PREMIER 269, 3,646 vulnerable customers from `VULNERABLE_FLAG`, and a payment success rate of 95.9 per cent from `SV_CLIENT_360`. Each answer names its definition.
Check: gov6_asked

### Spot the view that disagrees
Where: the Cortex Code sidebar
Approving a definition doesn't change anyone's calculation. It gives you a standard to compare against.

```prompt
Compare the metric success_rate in semantic view BANKING_HOL.AUDIT_PACK.SV_PAYMENTS_AUDIT with the approved Payment Success Rate definition in my "Retail Bank" Business Ontology Domain. Run read-only queries as role HOL_PARTICIPANT on warehouse BANKING_WH. Show both values, say why they differ and how many payments in BANKING_HOL.RAW_DATA.PAYMENTS explain the gap, by status. Then write, but do not run, the corrected metric expression for the audit view. Don't ask me any questions.
```
Expect: 99.1 against 95.9 per cent. The audit view counts every payment that hasn't failed as a success, including 1,283 PENDING and 313 RETURNED payments. The corrected expression counts only COMPLETED.
**Tip:** the audit pack belongs to GOV2's owners. The ontology tells them what the bank means. They decide when to change their view.

### Hold a proposed change for approval
Where: the Cortex Code sidebar
Definitions change. The point of governance is that a change is reviewed before it reaches any agent.

```prompt
In my "Retail Bank" Business Ontology Domain, propose a change to the description of the Vulnerable Customer node with SYSTEM$DRAFT_ONTOLOGY_TERM_UPDATE: keep the current approved description exactly and add the sentence "A customer who is not digitally active is also treated as vulnerable." at the end, and use editSourceType MANUAL. Do not approve it. Then read the node back with SYSTEM$GET_ONTOLOGY_TERM and show me the current approved description next to the pending edit, and the edit ID. Don't ask me any questions.
```
Expect: the approved description unchanged, and the new sentence shown only as a pending edit with an edit ID. Any agent asking today still gets the approved meaning.

### Turn the change down
Where: the Cortex Code sidebar

```prompt
Reject the pending edit on the Vulnerable Customer node in my "Retail Bank" Business Ontology Domain with SYSTEM$DELETE_ONTOLOGY_TERM_DRAFT using its edit ID. Then read the node back and confirm the description is unchanged and there is no pending edit. Don't ask me any questions.
```
Expect: the edit in state REJECTED, and the approved definition exactly as you signed it off.

## Check your work
`gov6_domain` passes once your `Retail Bank` Domain exists. `gov6_terms` needs seven approved nodes including both metrics. `gov6_relationships` needs five approved relationships. `gov6_linked` needs a link to a table or column and a link to `SV_CLIENT_360`. `gov6_asked` passes when your recent queries read the ontology and then queried `RB_CUSTOMERS`.

## In your bank
In production the Domain belongs to a business area, such as Retail Customers or Payments, and an accountable owner approves each definition. You rarely start from a blank page. Cortex Sense can draft definitions, relationships and links from the semantic views, dbt models and dashboards you already have, and you review them. Business Ontology can also import and export open formats such as RDF and Apache Ossie, so approved language is reused in other tools. A definition that conflicts with what an agent inferred wins, because it is the one the bank has approved. The same vocabulary supports Consumer Duty monitoring (one agreed meaning of a vulnerable customer), BCBS 239 style reporting (one meaning for each reported metric) and every agent you build in AI1 and OPS1.
