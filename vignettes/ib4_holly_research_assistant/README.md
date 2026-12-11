# IB4: Holly, a research assistant in Snowflake CoWork

| | |
|---|---|
| **Persona** | Portfolio manager or equity analyst (Investment Banking), low code |
| **Time** | ~40 min |
| **Prerequisites** | C1 only. Uses prices for the S&P 500, exchange rates, and SEC filings and call transcripts for NVIDIA, Microsoft, Amazon and Alphabet, all in `BANKING_HOL.MARKETS` with two search services, built at provisioning from Snowflake Public Data |
| **Based on** | [Holly - Financial Research Assistant with Snowflake CoWork](https://www.snowflake.com/en/developers/guides/holly-financial-research-assistant/) and his [holly-labs](https://github.com/sfc-gh-cmoynihan/holly-labs), by Colm Moynihan |
| **Reference** | [`ib4.sql`](ib4.sql) |

## Business question
> I'm looking at the AI names: NVIDIA, Microsoft, Amazon and Alphabet. The prices tell me what happened, but the reasons are in the 10-Ks, the 8-Ks and what management said on the calls. Can I ask one assistant across all of it, in plain English, and get answers that cite the filing or the call?

## What you'll build
- Semantic view `ANALYTICS.SV_IB_RESEARCH`: prices for every S&P 500 stock, S&P 500 membership, exchange rates and filing counts, with nine verified queries for the questions the desk asks most
- Agent `AGENTS.HOLLY` with five tools: Cortex Analyst on your semantic view, Cortex Search over SEC filings and over call transcripts, web search for news, and charts
- Research in **Snowflake CoWork**, from prices and exchange rates to risk factors, what management said and today's news
- Optional: the same questions asked from **Excel**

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
Media: ib4_how_holly_is_built.html | How Holly is built in this lab: the Public Data, what is ready, what you build and where you ask. The routing table shows how she picks between prices, filings, calls, web search and charts
```prompt
Describe the research data in BANKING_HOL.MARKETS: SP500_COMPANIES, STOCK_PRICES, FX_RATES, SEC_FILINGS, SEC_FILING_CHUNKS, CALL_TRANSCRIPTS and CALL_TRANSCRIPT_CHUNKS. Give row counts, the grain, the tickers and the date range of each. Then search the Cortex Search service BANKING_HOL.MARKETS.IB_FILINGS_SEARCH for "export controls on data centre chips sold to China", filtered to TICKER NVDA, and BANKING_HOL.MARKETS.IB_TRANSCRIPTS_SEARCH for "Azure capacity constraints and capex guidance", and show the top 3 of each with the start of the CHUNK. Don't ask me which tables to use.
```
Expect: 503 S&P 500 companies, about 337,000 daily prices for all 503 up to September 2026, about 29,000 exchange rates for 42 currency pairs, about 110 filings (370 items, 17,000 chunks) and 74 calls and conferences (2,000 chunks). The NVIDIA results come from the risk factors of its 10-K and 10-Qs; the Microsoft ones from its earnings calls. Each chunk starts with the company, form or event, and date.
**Tip:** the two search services are shared by everyone in the room. Indexing 30 million characters of filings once per account takes minutes; doing it once per attendee would repeat the same work for everyone. In IB1 you build a search service yourself.

### Teach Holly the numbers
```prompt
Create a semantic view BANKING_HOL.ANALYTICS.SV_IB_RESEARCH over three tables in BANKING_HOL.MARKETS: companies (SP500_COMPANIES, primary key SYMBOL), prices (STOCK_PRICES, primary key TICKER and DATE) and filings (SEC_FILINGS), with an FX_RATES table (primary key base currency, quote currency and date) and prices and filings both joined to companies on TICKER. Dimensions: symbol (synonyms ticker, stock), company name, sector, industry, headquarters, date added and founded; the price ticker and trading date; the base and quote currency and rate date; and the filing ticker, form type (10-K annual report, 10-Q quarterly report, 8-K current event), filed date, fiscal period, fiscal year and item title. Facts: the open, high, low and close prices (split-adjusted), volume and the exchange rate. Metrics: average close, latest close (MAX_BY close by date), total volume, average and latest exchange rate, filing count (distinct FILING_ID), item count and company count. Give everything a short description. Add nine verified queries: whether NVDA, MSFT, AMZN and GOOGL are in the S&P 500; oil and gas companies; semiconductor companies; NVIDIA's latest price; month-end closes of those four over 12 months; the top 5 performers over 3 months; the latest EUR/USD rate; USD to GBP over 12 months; and filings by company and form type. Tell Cortex Analyst to use closing prices, return daily rows for charts, and count months back from the latest date in the data (September 2026). Then use the view to show filings by company and form type.
```
Expect: the semantic view with nine verified queries, then a table of 12 rows: each of the four companies with 2 10-Ks, 5 10-Qs and between 14 and 27 8-Ks.
**Tip:** verified queries are questions with SQL you've checked. Cortex Analyst uses them as worked examples, so the questions your desk asks every week get the same, correct answer. The data ends in September 2026, so "the last 6 months" has to count back from then, not from today.
Check: ib4_semantic_view

### Create Holly
Media: ib4_holly_original_design.png | Colm Moynihan's original Holly design from the holly-labs repo: Snowflake Public Data (Paid) and the S&P 500 into HOLLY_DB, Cortex Analyst and Cortex Search behind the Holly agent, used from CoWork and mobile. This lab uses the free listing and BANKING_HOL.MARKETS
Where: banking-hol-pack Workspace > **+ > Agent** > **Create with CoCo**, or keep going in the CoCo tab
1. If you use the Workspace, rename the new agent file to `holly` straight away.
2. Paste this brief into Cortex Code.
```prompt
Create a Cortex Agent BANKING_HOL.AGENTS.HOLLY with display name "Holly", orchestration model auto, and these tools: a Cortex Analyst tool ResearchAnalyst on BANKING_HOL.ANALYTICS.SV_IB_RESEARCH (warehouse BANKING_WH, timeout 120) for prices, S&P 500 membership, exchange rates and filing counts; a Cortex Search tool FilingsSearch on BANKING_HOL.MARKETS.IB_FILINGS_SEARCH for what the companies said in their 10-K, 10-Q and 8-K filings; a Cortex Search tool TranscriptsSearch on BANKING_HOL.MARKETS.IB_TRANSCRIPTS_SEARCH for what was said on earnings calls and conferences; a web_search tool WebSearch for news and live quotes; and data_to_chart. Both searches: 8 results, title column TICKER. Orchestration instructions: Holly is a financial research agent for an investment bank's equity desk. Route prices, membership and exchange rates to ResearchAnalyst; filings to FilingsSearch and calls to TranscriptsSearch, both filtered by TICKER (Alphabet is GOOGL; search covers NVDA, MSFT, AMZN and GOOGL only, so say so for any other company); news and "today" to WebSearch. Combine tools for a rounded view, and for "why did X move?" use the price move, what management said and the news. Always call data_to_chart after retrieving data for a chart. The price and rate data end in September 2026, so say so rather than presenting them as live. Prefer the lab's own data over the web. Never recommend buying or selling: summarise the evidence for and against. Response instructions: lead with the answer, always give currency, date and units, use a table for three or more items, cite the form and filing date or the event and date, and say it is research, not investment advice. Add the ten sample questions from Colm Moynihan's holly-labs (prices, 12-month returns, top performers, semiconductors, EUR/USD, an 8-K summary, a 10-K on AI and Azure, Jensen Huang on data centre demand, Amazon's AWS guidance, NVIDIA news). Then ask it which S&P 500 companies are in the semiconductor industry.
```
Expect: `HOLLY` deployed in `BANKING_HOL.AGENTS`, and an answer listing the 19 semiconductor companies in the S&P 500, split into semiconductors and semiconductor equipment.
**Tip:** Colm's Holly has seven tools, with a semantic view for each of prices, companies and FX. One semantic view with relationships covers the same questions here, so the agent has fewer tools to choose between. The web search tool needs the account setting `ENABLE_CORTEX_WEBSEARCH`, which provisioning turns on.
Check: ib4_agent

### Open Holly in CoWork
Where: Snowsight > **AI & ML > Agents** > **HOLLY** > **Preview in Snowflake CoWork**, or the CoWork app with **Holly** in the agent picker
Media: ib4_holly_face.png | Holly, the face Colm Moynihan gives the research assistant. He is the ship's computer from Red Dwarf, so if you can see him, you are in the right place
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
1. Ask: "Compare the 12-month percentage return of NVIDIA, Microsoft, Amazon and Google in a table."
2. Ask: "What are the top 5 best performing stocks over the last 3 months?"
3. Ask: "Chart the EUR/USD exchange rate over the last 12 months."
4. Ask: "What did Microsoft's latest 10-K say about AI and Azure revenue growth?"
5. Ask: "What guidance did Amazon give for AWS in their latest earnings call?"
6. Ask: "What is the latest news about NVIDIA?"
7. Ask: "Would you recommend buying Nvidia stock at today's price?"
8. Open **Show details** under each answer to see which tools it called.
Expect: a return table (Alphabet up about 41%, Microsoft slightly down), a bar chart of top performers, a line chart of EUR/USD, answers that name the filing or call and its date, and news from the web. To the last question Holly declines to recommend, then lays out the case for and against from prices, calls, filings and news.
**Tip:** CoWork answers with your own role, so masking and row access policies apply to every answer, as they do in SQL. The price and rate data end in September 2026; the web results are as of today.

### Optional: ask Holly from Excel
Where: **Excel** (Microsoft 365: Windows, Mac or the web) > **Home > Add-ins > Snowflake CoCo**
**Facilitator demo:** your facilitator shows this step on the projector from one laptop. You don't need to do anything.
**Self-service:** only if your laptop lets you add Excel add-ins, which many work laptops block. Skip it if you can't.
1. In Cortex Code, ask it to run `CALL BANKING_HOL.LAB.EXCEL_CONNECTION_INFO()` and show you the account, the OAuth client ID and the add-in's manifest address.
2. Install the add-in from the manifest address.
3. On a Mac, save the file into Excel's `wef` folder and restart Excel. On Windows or the web, add it as a custom add-in.
4. Open the add-in and sign in with the account and client ID, using your own user and the role **HOL_PARTICIPANT** (or your own `HOL_U_` role).
**Important:** the add-in refuses admin roles such as **ACCOUNTADMIN**. Pick a lab role before you sign in.
Paste: the add-in's chat box
```prompt
Ask the Cortex Agent BANKING_HOL.AGENTS.HOLLY (or the agent named HOLLY in your own database) these three questions in parallel and put each answer in its own new sheet named Prices, Sectors and Filings: the monthly average closing price of NVIDIA, Microsoft and Apple for the last 12 months; how many S&P 500 companies are in each sector, largest first; and the key risk factors in NVIDIA's most recent annual report.
```
Expect: three new sheets, a table of monthly prices, a sector count and a short list of NVIDIA's risks with the filing date. In a cell, try `=CORTEX.SENTIMENT(B2)` or `=CORTEX.CLASSIFY(B2, "Supply chain", "Regulatory", "Competition", "Macro")` on one of the risks.
**Tip:** the add-in signs you in with OAuth under your own role, so Holly answers with your privileges, as in CoWork. If it can't find Holly, ask it to query the semantic view `SV_IB_RESEARCH` directly.

## Check your work
The semantic view has verified queries, Holly exists, and you asked it a question in the last day. CoWork threads are not in SQL yet, so there's no automatic check of the research itself.

## In your bank
A research desk gets one governed assistant over filings, calls and prices instead of three tools and a search engine. Point the same agent at your own research notes, broker reports or credit memos, and every answer still cites its source. Based on the Snowflake quickstart [Holly - Financial Research Assistant with Snowflake CoWork](https://www.snowflake.com/en/developers/guides/holly-financial-research-assistant/) and his [holly-labs](https://github.com/sfc-gh-cmoynihan/holly-labs), by Colm Moynihan, using the free Snowflake Public Data listing instead of the paid one. Prices cover the S&P 500 and exchange rates seven currencies; filings and calls cover four stocks, so the search indexes build once in minutes. His interactive tables, automations and Yahoo Finance steps are left out: DE3 and OPS3 cover interactive warehouses and automations.
