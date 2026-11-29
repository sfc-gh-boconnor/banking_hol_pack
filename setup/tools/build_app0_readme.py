"""Fill the APP0 README's SQL steps from the answer key, so the two never drift.
Each {{APP0_SECTION_n}} placeholder (or the SQL block it was replaced with) becomes the
statements of section n of vignettes/app0_plan_an_app/app0.sql, with a USE header.
Re-run after editing app0.sql (and run setup/tools/build_app_foundation.py too)."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sql = (ROOT / "vignettes/app0_plan_an_app/app0.sql").read_text()
readme_path = ROOT / "vignettes/app0_plan_an_app/README.md"
readme = readme_path.read_text()

HEAD = "USE SECONDARY ROLES NONE;\nUSE WAREHOUSE BANKING_WH;\nUSE SCHEMA BANKING_HOL.APPS;\n\n"
MARK = "-- APP0 section {n}: generated from app0.sql\n"


def section(n: int) -> str:
    start = sql.index(f"\n-- {n}. ")
    nxt = re.search(rf"\n-- {n + 1}\. |\n-- What the app will show first", sql[start + 1:])
    return sql[start + 1: start + 1 + nxt.start()].strip() + "\n"


for n in (4, 5, 6):
    body = MARK.format(n=n) + HEAD + section(n)
    block = re.compile(r"```sql\n(?:\{\{APP0_SECTION_%d\}\}|-- APP0 section %d: generated from app0\.sql\n.*?)\n?```" % (n, n), re.S)
    readme, k = block.subn(lambda _m: "```sql\n" + body + "```", readme)
    assert k == 1, f"section {n}: {k} blocks"
readme_path.write_text(readme)
print("APP0 README SQL steps filled from app0.sql")
