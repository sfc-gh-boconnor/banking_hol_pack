-- =====================================================
-- GOV6: Agree what the bank means with Business Ontology (solution)
-- Builds the Domain "Retail Bank <USER>" with seven approved definitions, five relationships,
-- seven links to the data that implements them, then holds a change for approval and rejects it.
-- Run as HOL_PARTICIPANT. Business Ontology is in preview: your role needs CREATE ONTOLOGY DOMAIN.
-- Re-runnable: it removes your Domain's contents first.
-- =====================================================
USE ROLE HOL_PARTICIPANT;
USE WAREHOUSE BANKING_WH;

-- 1. The two disagreements the ontology resolves
SELECT 'success rate (SV_CLIENT_360)' AS question, ROUND(SUCCESS_RATE_PCT, 1) AS value
FROM SEMANTIC_VIEW(BANKING_HOL.ANALYTICS.SV_CLIENT_360 METRICS payments.success_rate_pct)
UNION ALL
SELECT 'success rate (SV_PAYMENTS_AUDIT)', SUCCESS_RATE
FROM SEMANTIC_VIEW(BANKING_HOL.AUDIT_PACK.SV_PAYMENTS_AUDIT METRICS success_rate)
UNION ALL
SELECT 'vulnerable (VULNERABLE_FLAG)', COUNT_IF(VULNERABLE_FLAG) FROM BANKING_HOL.RAW_DATA.RB_CUSTOMERS
UNION ALL
SELECT 'vulnerable (not digitally active)', COUNT_IF(NOT DIGITAL_ACTIVE) FROM BANKING_HOL.RAW_DATA.RB_CUSTOMERS;

-- 2 to 7. Domain, definitions, relationships, links. Write calls need constant text, so each
-- statement is built here and run with EXECUTE IMMEDIATE. {D} is your Domain name.
EXECUTE IMMEDIATE $$
DECLARE
  dom VARCHAR DEFAULT 'Retail Bank ' || REGEXP_REPLACE(UPPER(CURRENT_USER()), '[^A-Z0-9_]', '_');
  terms ARRAY DEFAULT ARRAY_CONSTRUCT(
    '{"name":"Retail Customer","itemKind":"ENTITY","synonyms":["Customer","Personal customer","Account holder"],"description":"An individual who holds at least one personal account with the bank, recorded in BANKING_HOL.RAW_DATA.RB_CUSTOMERS. A corporate client is not a retail customer."}',
    '{"name":"Corporate Client","itemKind":"ENTITY","synonyms":["Client","Business customer"],"description":"A business that banks with us and is looked after by a relationship manager, recorded as a client in semantic view BANKING_HOL.ANALYTICS.SV_CLIENT_360."}',
    '{"name":"Payment","itemKind":"ENTITY","synonyms":["Corporate payment"],"description":"A single instruction to move money from a corporate client account through a payment scheme. Its status is COMPLETED, PENDING, FAILED or RETURNED."}',
    '{"name":"Vulnerable Customer","itemKind":"TERM","synonyms":["Customer in vulnerable circumstances","Vulnerable client"],"description":"A retail customer who, because of their personal circumstances, is especially likely to be harmed. The bank register is RB_CUSTOMERS.VULNERABLE_FLAG: customers aged 75 or over, long-term sick, or low-income lone parents, plus others colleagues have identified. Not being digitally active does not by itself make a customer vulnerable."}',
    '{"name":"Customer Segment","itemKind":"DIMENSION","synonyms":["Segment","Customer group"],"description":"How the bank groups retail customers: YOUNG_ADULT (under 25), MASS_AFFLUENT (income of 50,000 pounds or more), PREMIER (income of 100,000 pounds or more) and MASS (everyone else). It is not the same as a customer value segment."}',
    '{"name":"Attrition Rate","itemKind":"METRIC","synonyms":["Churn rate","Customer attrition"],"description":"The share of retail customers who closed their relationship with the bank in the last 12 months. The 3-month probability from the attrition model is a different measure and must not be called Attrition Rate.","formula":"COUNT_IF(churned) / COUNT(*)","formulaSource":"BANKING_HOL.RAW_DATA.RB_CUSTOMERS"}',
    '{"name":"Payment Success Rate","itemKind":"METRIC","synonyms":["Success rate","Payment completion rate"],"description":"The share of corporate payments that reached COMPLETED. Payments that are PENDING or RETURNED are not successes.","formula":"COUNT_IF(status = ''COMPLETED'') / COUNT(*)","formulaSource":"BANKING_HOL.RAW_DATA.PAYMENTS"}'
  );
  rels ARRAY DEFAULT ARRAY_CONSTRUCT(
    ARRAY_CONSTRUCT('Customer Segment', 'Retail Customer', 'CLASSIFIES', ''),
    ARRAY_CONSTRUCT('Retail Customer', 'Vulnerable Customer', 'HAS_VARIANT', ''),
    ARRAY_CONSTRUCT('Attrition Rate', 'Retail Customer', 'MEASURES', ''),
    ARRAY_CONSTRUCT('Payment Success Rate', 'Payment', 'MEASURES', ''),
    ARRAY_CONSTRUCT('Corporate Client', 'Payment', 'CUSTOM', 'makes')
  );
  links ARRAY DEFAULT ARRAY_CONSTRUCT(
    ARRAY_CONSTRUCT('Retail Customer', '{"refType":"TABLE","fqn":"BANKING_HOL.RAW_DATA.RB_CUSTOMERS","objectName":"RB_CUSTOMERS"}', 'DESCRIBES'),
    ARRAY_CONSTRUCT('Vulnerable Customer', '{"refType":"COLUMN","fqn":"BANKING_HOL.RAW_DATA.RB_CUSTOMERS","dimensionName":"VULNERABLE_FLAG"}', 'DESCRIBES'),
    ARRAY_CONSTRUCT('Customer Segment', '{"refType":"COLUMN","fqn":"BANKING_HOL.RAW_DATA.RB_CUSTOMERS","dimensionName":"SEGMENT"}', 'DESCRIBES'),
    ARRAY_CONSTRUCT('Attrition Rate', '{"refType":"COLUMN","fqn":"BANKING_HOL.RAW_DATA.RB_CUSTOMERS","dimensionName":"CHURNED"}', 'DESCRIBES'),
    ARRAY_CONSTRUCT('Payment', '{"refType":"TABLE","fqn":"BANKING_HOL.RAW_DATA.PAYMENTS","objectName":"PAYMENTS"}', 'DESCRIBES'),
    ARRAY_CONSTRUCT('Corporate Client', '{"refType":"SEMANTIC_VIEW","fqn":"BANKING_HOL.ANALYTICS.SV_CLIENT_360"}', 'RELATED_SEMANTIC_VIEW'),
    ARRAY_CONSTRUCT('Payment Success Rate', '{"refType":"SEMANTIC_VIEW","fqn":"BANKING_HOL.ANALYTICS.SV_CLIENT_360","subObjectType":"METRIC","entityQualifier":"PAYMENTS","subObjectName":"SUCCESS_RATE_PCT"}', 'RELATED_SEMANTIC_VIEW')
  );
  stmt VARCHAR;
BEGIN
  -- 2. Your Domain (left alone if it already exists)
  stmt := 'SELECT SYSTEM$CREATE_ONTOLOGY_DOMAIN(''' || dom || ''', ''Agreed vocabulary for our retail and corporate bank: who our customers are, which of them are vulnerable and how we measure payments and attrition.'')';
  BEGIN EXECUTE IMMEDIATE :stmt; EXCEPTION WHEN OTHER THEN NULL; END;

  -- 3. Draft the seven definitions (nothing is live yet)
  FOR i IN 0 TO ARRAY_SIZE(terms) - 1 DO
    stmt := 'SELECT SYSTEM$DRAFT_ONTOLOGY_TERM(''' ||
      REPLACE(TO_VARCHAR(OBJECT_INSERT(OBJECT_INSERT(PARSE_JSON(GET(terms, i)::VARCHAR), 'domainName', dom), 'sourceType', 'MANUAL')), '''', '''''') || ''')';
    EXECUTE IMMEDIATE :stmt;
  END FOR;

  -- 4. Approve them as the data owner
  FOR i IN 0 TO ARRAY_SIZE(terms) - 1 DO
    stmt := 'SELECT SYSTEM$APPROVE_ONTOLOGY_TERM(''' || dom || '.' || PARSE_JSON(GET(terms, i)::VARCHAR):name::VARCHAR || ''')';
    EXECUTE IMMEDIATE :stmt;
  END FOR;

  -- 5. Relationships: draft, then approve (both ends are active now)
  FOR i IN 0 TO ARRAY_SIZE(rels) - 1 DO
    stmt := 'SELECT SYSTEM$DRAFT_ONTOLOGY_RELATIONSHIP(''' || dom || '.' || GET(GET(rels, i), 0)::VARCHAR || ''', ''' || dom || '.' || GET(GET(rels, i), 1)::VARCHAR
      || ''', ''' || GET(GET(rels, i), 2)::VARCHAR || ''', ''' || GET(GET(rels, i), 3)::VARCHAR || ''', ''MANUAL'')';
    EXECUTE IMMEDIATE :stmt;
    stmt := 'SELECT SYSTEM$APPROVE_ONTOLOGY_RELATIONSHIP(''' || dom || '.' || GET(GET(rels, i), 0)::VARCHAR || ''', ''' || dom || '.' || GET(GET(rels, i), 1)::VARCHAR
      || ''', ''' || GET(GET(rels, i), 2)::VARCHAR || ''')';
    EXECUTE IMMEDIATE :stmt;
  END FOR;

  -- 6. Link each definition to the object that implements it
  FOR i IN 0 TO ARRAY_SIZE(links) - 1 DO
    stmt := 'SELECT SYSTEM$CREATE_ONTOLOGY_ASSOCIATION(''' || dom || '.' || GET(GET(links, i), 0)::VARCHAR || ''', ''' || GET(GET(links, i), 1)::VARCHAR
      || ''', ''' || GET(GET(links, i), 2)::VARCHAR || ''')';
    EXECUTE IMMEDIATE :stmt;
  END FOR;

  -- 7. Propose a change to Vulnerable Customer. An edit replaces the whole description, so it
  --    keeps the approved text and adds one sentence. It waits for approval.
  stmt := 'SELECT SYSTEM$DRAFT_ONTOLOGY_TERM_UPDATE(''' || dom || '.Vulnerable Customer'', ''' ||
    REPLACE(TO_VARCHAR(OBJECT_CONSTRUCT('description', PARSE_JSON(GET(terms, 3)::VARCHAR):description::VARCHAR || ' A customer who is not digitally active is also treated as vulnerable.', 'editSourceType', 'MANUAL')), '''', '''''') || ''')';
  EXECUTE IMMEDIATE :stmt;
  RETURN dom;
END;
$$;

-- 8. The approved definition is unchanged while the edit is pending. This name must be written
--    out (it can't be built): run SELECT SYSTEM$GET_ONTOLOGY_TERM('Retail Bank <YOUR USER>.Vulnerable Customer');
--    and read "pendingEdit"."editId". Turn the change down with
--    SELECT SYSTEM$DELETE_ONTOLOGY_TERM_DRAFT('<editId>');

-- 9. What you built
SELECT D.VALUE:name::VARCHAR AS DOMAIN_NAME, D.VALUE:termCount::INT AS TERMS, D.VALUE:relationshipCount::INT AS RELATIONSHIPS,
       D.VALUE:associationCount::INT AS LINKS, D.VALUE:termsByKind AS BY_KIND
FROM (SELECT PARSE_JSON(SYSTEM$GET_ONTOLOGY_SUMMARY()) AS S) X, LATERAL FLATTEN(INPUT => X.S:domains) D
WHERE D.VALUE:name::VARCHAR = 'Retail Bank ' || REGEXP_REPLACE(UPPER(CURRENT_USER()), '[^A-Z0-9_]', '_');
