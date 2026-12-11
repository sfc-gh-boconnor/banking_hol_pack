"""Browser test of the attendee first-visit flow on an event account: sign in, the welcome form, the lab home page.

  ROOM_PASSWORD=... python3 setup/tools/browser_claim_test.py --app-url https://<app> --users ATTENDEE_148,ATTENDEE_149,ATTENDEE_150

Each attendee gets a fresh browser: signs in at the app with the room password (from the environment, never printed),
fills the welcome form a walk-in sees (first name, last name, work email, team), presses Start the lab, and waits for the
lab home page. Times each step and reports the memory of all the browsers together. Submitting the form claims the
spare seat (LAB.CLAIM_SPARE): it changes the seat's row in LAB.ATTENDEES and the Snowflake user's name and email.
Take the before-state first and put it back after with setup/tools/browser_claim_restore.sql. The email is a fake
@example.com address and the names are 'Test' plus the seat number. There is no photo step: attendees don't need one.
"""
import argparse, json, os, sys, threading, time
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

OUT = "/tmp/browser_profile"
peak = {"mb": 0}


def total_mb():
    """Memory of this process and all its children (the browsers), in MB."""
    try:
        import psutil
        me = psutil.Process()
        return round(sum(p.memory_info().rss for p in [me] + me.children(recursive=True)) / 1e6)
    except Exception:
        return None


def watch(stop):
    while not stop.is_set():
        mb = total_mb()
        if mb:
            peak["mb"] = max(peak["mb"], mb)
        time.sleep(1)


def run_user(app_url, user, password, results):
    r = {"user": user, "steps": {}, "ok": False}
    p = sync_playwright().start()  # one Playwright per thread: its sync API is not shared
    browser = p.chromium.launch(headless=True)
    page = None
    try:
        page = browser.new_context(viewport={"width": 1280, "height": 900}).new_page()
        t = time.time()
        page.goto(app_url, wait_until="domcontentloaded", timeout=120_000)
        page.get_by_label("Username", exact=False).fill(user, timeout=60_000)
        page.get_by_label("Password", exact=False).fill(password)
        page.get_by_role("button", name="Sign in", exact=False).click()
        page.wait_for_url(lambda u: "snowflakecomputing.app" in u and "login" not in u.lower() and "oauth" not in u.lower(), timeout=120_000)
        r["steps"]["sign_in_s"] = round(time.time() - t, 1)

        # the app loads the seat after the page appears: let it settle, then see whether the welcome form (spare seat) shows
        t = time.time()
        start = page.get_by_role("button", name="Start the lab")
        home = page.get_by_text("Choose your pathway", exact=False)
        start.or_(home).first.wait_for(timeout=90_000)
        page.wait_for_load_state("networkidle", timeout=60_000)
        try:
            start.wait_for(timeout=10_000)  # the seat's state arrives after the first paint
        except PWTimeout:
            pass
        r["steps"]["page_ready_s"] = round(time.time() - t, 1)
        r["welcome_form_shown"] = start.count() > 0

        if r["welcome_form_shown"]:
            t = time.time()
            page.get_by_placeholder("First name").fill("Test")
            page.get_by_placeholder("Last name").fill(f"Seat {user[-3:]}")
            page.get_by_placeholder("Work email").fill(f"test-{user.lower()}@example.com")
            start.click()
            start.wait_for(state="detached", timeout=90_000)
            home.first.wait_for(timeout=90_000)
            r["steps"]["submit_form_s"] = round(time.time() - t, 1)
        page.screenshot(path=os.path.join(OUT, f"{user}_home.png"))
        r["ok"] = home.count() > 0 and start.count() == 0
    except PWTimeout as e:
        r["error"] = f"timeout: {str(e).splitlines()[0][:160]}"
    except Exception as e:
        r["error"] = str(e).splitlines()[0][:200]
    finally:
        if page is not None and not r["ok"]:
            try:
                page.screenshot(path=os.path.join(OUT, f"{user}_fail.png"), full_page=True)
            except Exception:
                pass
        browser.close()
        p.stop()
    results.append(r)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--app-url", required=True)
    a.add_argument("--users", required=True, help="comma-separated attendee names")
    a.add_argument("--wave-size", type=int, default=0, help="browsers at once (0 = all users at once); the next wave starts when the last has finished")
    a.add_argument("--stagger", type=float, default=2, help="seconds between browsers starting within a wave")
    a = a.parse_args()
    pw = os.environ.get("ROOM_PASSWORD")
    if not pw:
        sys.exit("Set ROOM_PASSWORD (the room password) in the environment")
    os.makedirs(OUT, exist_ok=True)
    users = a.users.split(",")
    results, stop = [], threading.Event()
    threading.Thread(target=watch, args=(stop,), daemon=True).start()
    t0 = time.time()
    size = a.wave_size or len(users)
    waves = [users[i:i + size] for i in range(0, len(users), size)]
    for n, wave in enumerate(waves, 1):
        threads = [threading.Thread(target=run_user, args=(a.app_url, u, pw, results)) for u in wave]
        for th in threads:
            th.start()
            time.sleep(a.stagger)
        for th in threads:
            th.join()
        print(f"wave {n}/{len(waves)} done: {sum(r['ok'] for r in results)}/{len(results)} ok, peak {peak['mb']} MB", file=sys.stderr, flush=True)
    stop.set()
    summary = {"users": len(users), "ok": sum(r["ok"] for r in results), "minutes": round((time.time() - t0) / 60, 1),
               "peak_memory_mb_all_browsers": peak["mb"], "results": sorted(results, key=lambda r: r["user"])}
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
