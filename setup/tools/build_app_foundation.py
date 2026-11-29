"""Build setup/catchup/app_foundation.sql from vignettes/app0_plan_an_app/app0.sql, adding
CATCHUP_STEP progress lines before each numbered section and dropping the closing SELECTs.
Re-run after changing app0.sql so the Fast-forward builds exactly what APP0 builds."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
src = (ROOT / "vignettes/app0_plan_an_app/app0.sql").read_text()

STEPS = {
    "1": "Scoring the name mentions against our customers",
    "2": "Creating the table the app saves decisions to",
    "3": "Placing each mention and customer on the map",
    "4": "Linking victims, mule accounts and devices (the fraud network)",
    "5": "Gathering the case evidence and protecting the notes",
    "6": "Building the fraud investigations semantic view",
}
total = len(STEPS)

body = src.split("USE SCHEMA BANKING_HOL.APPS;", 1)[1]
body = body.split("-- What the app will show first", 1)[0].rstrip() + "\n"
for n, text in STEPS.items():
    marker = f"\n-- {n}. "
    assert marker in body, n
    body = body.replace(marker, f"\nCALL BANKING_HOL.LAB.CATCHUP_STEP({n}, {total}, '{text}');\n-- {n}. ", 1)

header = """-- =====================================================
-- CATCH-UP: the investigation data (for APP1)
-- Gives you everything APP0 builds: the review queue, the decisions table, where each
-- mention and customer is on the map, the fraud network, the case evidence with notes
-- protected, and the SV_FRAUD_INVESTIGATIONS semantic view, all in BANKING_HOL.APPS.
-- GENERATED from vignettes/app0_plan_an_app/app0.sql by setup/tools/build_app_foundation.py:
-- edit app0.sql, then re-run the tool. Run by the Fast-forward button (a Jinja template:
-- RUN_CATCHUP passes LAB_DB and LAB_ROLE). Safe to re-run.
-- =====================================================
USE ROLE {{ LAB_ROLE }};
USE SECONDARY ROLES NONE;
USE WAREHOUSE BANKING_WH;
USE SCHEMA {{ LAB_DB }}.APPS;
"""
# multi-user lab: build in the attendee's own database (setup/17_multi_user.sql)
body = re.sub(r"\bBANKING_HOL\.(ANALYTICS|AGENTS|APPS|GOVERNANCE|ML|REALTIME|SEARCH_LAB|SPARK_LAB)(?![A-Z0-9_])", r"{{ LAB_DB }}.\1", body)
out = ROOT / "setup/catchup/app_foundation.sql"
out.write_text(header + body)
print(f"wrote {out.relative_to(ROOT)}: {total} steps, {len(body.splitlines())} lines")
