# IB4: Holly, a research assistant in Snowflake CoWork

| | |
|---|---|
| **Persona** | Portfolio manager or equity analyst (Investment Banking), low code |
| **Time** | ~30 min |
| **Prerequisites** | C1 only. Uses SEC filings, call transcripts and prices for NVIDIA, Microsoft, Amazon and Alphabet in `BANKING_HOL.MARKETS`, with two search services built at provisioning from Snowflake Public Data |
| **Based on** | [Holly - Financial Research Assistant with Snowflake CoWork](https://www.snowflake.com/en/developers/guides/holly-financial-research-assistant/) by Colm Moynihan |
| **Reference** | [`ib4.sql`](ib4.sql) |

## Business question
> I'm looking at the AI names: NVIDIA, Microsoft, Amazon and Alphabet. The prices tell me what happened, but the reasons are in the 10-Ks, the 8-Ks and what management said on the calls. Can I ask one assistant across all of it, in plain English, and get answers that cite the filing or the call?

## What you'll build
- Semantic view `ANALYTICS.SV_IB_RESEARCH`: prices, S&P 500 membership and filing counts, with verified queries for the questions the desk asks most
- Agent `AGENTS.HOLLY` with four tools: Cortex Analyst on your semantic view, Cortex Search over SEC filings and over call transcripts, and charts
- Research on the four stocks in **Snowflake CoWork**, from prices to risk factors to "should I buy?"

## Steps
### Open Cortex Code
Where: the **CoCo** tab, **New session**
Media: ai4_open_coco.mp4 | CoCo > New session, then paste the first prompt
1. At the top left of Snowsight, switch the toggle from **Home** to **CoCo**.
2. Press **New session**.
3. Paste each prompt in this module into the **How can I help?** box, and **Allow** the queries.
**Tip:** the data is real: SEC EDGAR filings, earnings call transcripts and stock prices from **Snowflake Public Data (Free)** on the Marketplace, installed in your account at provisioning.
Expect: the Cortex Code screen with a **How can I help?** box

### Meet the research data
```prompt
Describe the research data in BANKING_HOL.MARKETS: SP500_COMPANIES, STOCK_PRICES, SEC_FILINGS, SEC_FILING_CHUNKS, CALL_TRANSCRIPTS and CALL_TRANSCRIPT_CHUNKS. Give row counts, the grain, the tickers and the date range of each. Then search the Cortex Search service BANKING_HOL.MARKETS.IB_FILINGS_SEARCH for "export controls on data centre chips sold to China", filtered to TICKER NVDA, and BANKING_HOL.MARKETS.IB_TRANSCRIPTS_SEARCH for "Azure capacity constraints and capex guidance", and show the top 3 of each with the start of the CHUNK. Don't ask me which tables to use.
```
Expect: 503 S&P 500 companies, about 21,000 daily prices for 31 tickers up to September 2026, about 110 filings (370 items, 17,000 chunks) and 74 calls and conferences (2,000 chunks). The NVIDIA results come from the risk factors of its 10-K and 10-Qs; the Microsoft ones from its earnings calls. Each chunk starts with the company, form or event, and date.
**Tip:** the two search services are shared by everyone in the room. Indexing 30 million characters of filings once per account takes minutes; doing it once per attendee would repeat the same work for everyone. In IB1 you build a search service yourself.

### Teach Holly the numbers
```prompt
Create a semantic view BANKING_HOL.ANALYTICS.SV_IB_RESEARCH over three tables in BANKING_HOL.MARKETS: companies (SP500_COMPANIES, primary key SYMBOL), prices (STOCK_PRICES, primary key TICKER and DATE) and filings (SEC_FILINGS), with prices and filings both joined to companies on TICKER. Dimensions: symbol (synonyms ticker, stock), company name, sector, industry, headquarters, date added and founded; the price ticker and trading date; and the filing ticker, form type (10-K annual report, 10-Q quarterly report, 8-K current event), filed date, fiscal period, fiscal year and item title. Facts: the open, high, low and close prices (split-adjusted) and volume. Metrics: average close, latest close (MAX_BY close by date), total volume, filing count (distinct FILING_ID), item count and company count. Give everything a short description. Add three verified queries: whether NVDA, MSFT, AMZN and GOOGL are in the S&P 500; filings by company and form type; and the month-end close of those four stocks over the last 12 months. Then use the view to show filings by company and form type.
```
Expect: the semantic view with three verified queries, then a table of 12 rows: each of the four companies with 2 10-Ks, 5 10-Qs and between 14 and 27 8-Ks.
**Tip:** verified queries are questions with SQL you've checked. Cortex Analyst uses them as worked examples, so the questions your desk asks every week get the same, correct answer.
Check: ib4_semantic_view

### Create Holly
Where: banking-hol-pack Workspace > **+ > Agent** > **Create with CoCo**, or keep going in the CoCo tab
1. If you use the Workspace, rename the new agent file to `holly` straight away.
2. Paste this brief into Cortex Code.
```prompt
Create a Cortex Agent BANKING_HOL.AGENTS.HOLLY with display name "Holly", orchestration model auto, and these tools: a Cortex Analyst tool ResearchAnalyst on BANKING_HOL.ANALYTICS.SV_IB_RESEARCH (warehouse BANKING_WH) for prices, S&P 500 membership and filing counts; a Cortex Search tool FilingsSearch on BANKING_HOL.MARKETS.IB_FILINGS_SEARCH for what the companies said in their 10-K, 10-Q and 8-K filings; a Cortex Search tool TranscriptsSearch on BANKING_HOL.MARKETS.IB_TRANSCRIPTS_SEARCH for what was said on earnings calls and conferences; and data_to_chart. Both searches: 8 results, title column TICKER. Instructions: Holly is a research assistant for an investment bank's equity desk covering NVDA, MSFT, AMZN and GOOGL. Use tables for numbers, give the date of every price, cite the form type and filing date for filings and the event and date for calls, filter searches by ticker when a company is named, and combine all three tools for a rounded view of a stock. Never give a buy or sell recommendation: summarise the evidence for and against and say it is research, not investment advice. Add the six sample questions from the Holly quickstart. Then ask it whether the four companies are in the S&P 500.
```
Expect: `HOLLY` deployed in `BANKING_HOL.AGENTS`, and an answer listing the four companies with their sector and the date each joined the index.
**Tip:** the quickstart's Holly has five tools: three semantic views and two searches. One semantic view with relationships covers the same questions here, so the agent has fewer tools to choose between.
Check: ib4_agent

### Open Holly in CoWork
Where: Snowsight > **AI & ML > Agents** > **HOLLY** > **Preview in Snowflake CoWork**, or the CoWork app with **Holly** in the agent picker
CoWork opens on its own page.
1. Open **HOLLY** from the list of agents.
2. Press **Preview in Snowflake CoWork**.
3. In CoWork, open the settings under your name and check the role is **HOL_PARTICIPANT** and the warehouse is **BANKING_WH**.
Paste: the **CoWork** chat box (not the Cortex Code sidebar)
```prompt
Plot the share price of Microsoft, Amazon, Google and Nvidia over the last 12 months.
```
Expect: a line chart of the four stocks and a table of start and end prices with the change. Holly says the data ends on 11 September 2026. Open **Show details** under the answer to see the SQL Cortex Analyst wrote from your semantic view.
Check: ib4_holly_used

### Research a stock
Paste: the **CoWork** chat box
1. Ask: "What did Nvidia's management say about data centre demand on the latest earnings call?"
2. Ask: "What risks does Nvidia's latest 10-K highlight about export controls?"
3. Ask: "Compare Nvidia and Microsoft's growth from their latest annual reports in a table."
4. Ask: "Would you recommend buying Nvidia stock at today's price?"
5. Open **Show details** under each answer to see which tools it called.
Expect: answers that name the call and its date, quote the 10-K filed on 25 February 2026, and put the two companies' figures side by side. To the last question Holly declines to recommend, then lays out the case for and against from prices, calls and filings.
**Tip:** CoWork answers with your own role, so masking and row access policies apply to every answer, as they do in SQL.

## Check your work
The semantic view has verified queries, Holly exists, and you asked it a question in the last day. CoWork threads are not in SQL yet, so there's no automatic check of the research itself.

## In your bank
A research desk gets one governed assistant over filings, calls and prices instead of three tools and a search engine. Point the same agent at your own research notes, broker reports or credit memos, and every answer still cites its source. Based on the Snowflake quickstart [Holly - Financial Research Assistant with Snowflake CoWork](https://www.snowflake.com/en/developers/guides/holly-financial-research-assistant/) by Colm Moynihan, using the free Snowflake Public Data listing and four stocks instead of the paid listing and the whole S&P 500.
