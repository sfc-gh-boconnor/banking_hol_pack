"""Diagnose the lab search box in a real browser, without claiming a seat or writing anything.

  ROOM_PASSWORD=... python3 setup/tools/browser_search_check.py --app-url https://<app> --user ATTENDEE_005 [--ask]

Signs in, opens Search the lab, types a query, and reports whether results come back, which /api/ calls it made (status and
time), and the first few result titles. With --ask it also presses Enter once to get the AI answer (one AI call).
"""
import argparse, json, os, re, sys, time
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

OUT = "/tmp/browser_profile"


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--app-url", required=True)
    a.add_argument("--user", required=True)
    a.add_argument("--query", default="masking policy")
    a.add_argument("--ask", action="store_true")
    a = a.parse_args()
    pw = os.environ.get("ROOM_PASSWORD") or sys.exit("Set ROOM_PASSWORD")
    os.makedirs(OUT, exist_ok=True)
    calls = []
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        page = b.new_context(viewport={"width": 1280, "height": 900}).new_page()
        t0 = time.time()
        page.on("response", lambda r: calls.append({"t": round(time.time() - t0, 1), "status": r.status, "path": re.sub(r"\?.*", "", r.url.split(".app", 1)[-1])[:60]})
                if "/api/" in r.url else None)
        page.goto(a.app_url, wait_until="domcontentloaded", timeout=120_000)
        page.get_by_label("Username", exact=False).fill(a.user, timeout=60_000)
        page.get_by_label("Password", exact=False).fill(pw)
        page.get_by_role("button", name="Sign in", exact=False).click()
        page.wait_for_url(lambda u: "snowflakecomputing.app" in u and "login" not in u.lower() and "oauth" not in u.lower(), timeout=120_000)
        page.wait_for_load_state("networkidle", timeout=60_000)
        out = {"url_path": re.sub(r"https://[^/]+", "", page.url) or "/"}

        btn = page.get_by_role("button", name="Search the lab", exact=True)
        out["search_buttons_found"] = btn.count()
        try:
            btn.first.click(timeout=15_000)
            out["opened"] = True
        except PWTimeout as e:
            out["opened"] = False
            out["click_error"] = str(e).splitlines()[0][:160] + " | " + (str(e).splitlines()[3][:160] if len(str(e).splitlines()) > 3 else "")
            page.screenshot(path=os.path.join(OUT, "search_closed.png"))
            print(json.dumps(out, indent=1)); b.close(); return
        box = page.get_by_placeholder(re.compile("Search, or ask"))
        mark = len(calls)
        box.fill(a.query)
        page.wait_for_timeout(4000)
        out["calls_after_typing"] = calls[mark:]
        dialog = page.get_by_role("dialog")
        out["results_text_sample"] = dialog.inner_text()[:600].replace("\n", " | ")
        page.screenshot(path=os.path.join(OUT, "search_results.png"))
        if a.ask:
            mark = len(calls)
            t = time.time()
            box.press("Enter")
            try:
                dialog.get_by_label("AI answer").wait_for(timeout=15_000)
                dialog.get_by_text("Reading the lab", exact=False).wait_for(state="detached", timeout=90_000)
                out["ask_seconds"] = round(time.time() - t, 1)
            except PWTimeout:
                out["ask_seconds"] = None
            out["calls_after_ask"] = calls[mark:]
            out["answer_sample"] = dialog.get_by_label("AI answer").inner_text()[:400].replace("\n", " | ") if dialog.get_by_label("AI answer").count() else None
            page.screenshot(path=os.path.join(OUT, "search_answer.png"))
        b.close()
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
