"""Random-actions browser test of the attendee experience on an event account.

  ROOM_PASSWORD=... python3 setup/tools/browser_actions_test.py --app-url https://<app> --users ATTENDEE_002,... \
      [--wave-size 15] [--actions 10] [--seed 1]

Each attendee gets a fresh browser: signs in with the room password (from the environment, never printed), claims the spare seat
with the welcome form (the Messages bar only appears once the seat is claimed), then does N random actions from:
  navigate    the top navigation (Labs, Architecture, Data Map, Executive Demo)
  module      a random module page
  search      the lab search box (types a query, does not press Enter, so no AI answer is asked for)
  message     sends a message to the helpers
  raise_hand  raises a hand, then lowers it
  profile     opens My profile, sets the job title, saves
  demo        the Executive Demo: clicks Next through some stops
It times every action, notes failures and any 5xx from the app, and reports the memory of all the browsers together.
Everything written is tagged [loadtest]: clean it up with setup/tools/browser_actions_cleanup.sql, and put the seats back with
setup/tools/browser_claim_restore.sql.
"""
import argparse, json, os, random, re, sys, threading, time
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

OUT = "/tmp/browser_profile"
TAG = "[loadtest]"
MODULES = ["C0", "C1", "DE1", "DE2", "DE3", "DE4", "DE5", "DA0", "DA1", "DA2", "DA3", "DA4", "DA5", "DA6", "DS0", "DS1", "DS2", "DS3", "DS4",
           "IB1", "IB2", "IB3", "OPS1", "OPS2", "OPS3", "OPS4", "AI1", "AI2", "AI3", "AI4", "AI5", "GOV1", "GOV2", "GOV3", "GOV4", "GOV5", "GOV6"]
NAV = ["Labs", "Architecture", "Data Map", "Executive Demo"]
QUERIES = ["payments", "masking policy", "attrition", "dynamic tables", "fast-forward", "semantic view", "earnings calls"]
ACTIONS = ["navigate", "module", "search", "message", "raise_hand", "profile", "demo"]
peak = {"mb": 0}
errors5xx = []
lock = threading.Lock()


def total_mb():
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


def settle(page, ms=15_000):
    try:
        page.wait_for_load_state("networkidle", timeout=ms)
    except PWTimeout:
        pass


def open_messages(page):
    if page.get_by_label("Message the helpers").count() == 0:
        page.get_by_role("button", name=re.compile(r"^Messages")).first.click(timeout=30_000)
    page.get_by_label("Message the helpers").wait_for(timeout=30_000)


def close_sheet(page):
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)


def do_navigate(page, base, user, rnd):
    name = rnd.choice(NAV)
    page.get_by_role("link", name=re.compile(rf"^{name}$", re.I)).first.click(timeout=30_000)
    page.wait_for_load_state("domcontentloaded")
    settle(page)
    if page.get_by_text("Application error", exact=False).count():
        raise RuntimeError(f"error page on {name}")


def do_module(page, base, user, rnd):
    code = rnd.choice(MODULES)
    page.goto(f"{base}/module/{code}", wait_until="domcontentloaded", timeout=60_000)
    page.get_by_text(code, exact=False).first.wait_for(timeout=30_000)
    settle(page)
    page.mouse.wheel(0, rnd.randint(400, 2400))
    page.wait_for_timeout(500)


def do_search(page, base, user, rnd):
    page.get_by_role("button", name=re.compile("Search the lab", re.I)).first.click(timeout=30_000)
    box = page.get_by_placeholder(re.compile("Search, or ask"))
    box.fill(rnd.choice(QUERIES), timeout=30_000)
    page.wait_for_timeout(2500)
    close_sheet(page)


def do_message(page, base, user, rnd):
    open_messages(page)
    body = f"{TAG} hello from {user} {rnd.randint(1000, 9999)}"
    page.get_by_label("Message the helpers").fill(body)
    page.get_by_role("button", name="Send", exact=True).click()
    page.get_by_text(body, exact=False).first.wait_for(timeout=20_000)
    close_sheet(page)


def do_raise_hand(page, base, user, rnd):
    page.get_by_role("button", name=re.compile(r"^(Raise hand|Hand raised)")).first.click(timeout=30_000)
    page.get_by_role("dialog").wait_for(timeout=20_000)
    raise_btn = page.get_by_role("dialog").get_by_role("button", name=re.compile(r"^Raise hand"))
    if raise_btn.count():
        raise_btn.first.click()
    lower = page.get_by_role("button", name=re.compile(r"lower my hand", re.I))
    lower.first.wait_for(timeout=20_000)
    lower.first.click()
    page.wait_for_timeout(500)
    close_sheet(page)


def do_profile(page, base, user, rnd):
    open_messages(page)
    page.get_by_role("button", name=re.compile(r"^(Add a photo|My profile)$")).first.click(timeout=30_000)
    page.get_by_label("Job title").fill(TAG, timeout=30_000)
    save = page.get_by_role("button", name="Save", exact=True)
    save.click()
    save.wait_for(state="detached", timeout=30_000)
    close_sheet(page)


def do_demo(page, base, user, rnd):
    page.goto(f"{base}/demo", wait_until="domcontentloaded", timeout=60_000)
    page.get_by_role("button", name=re.compile(r"^Next")).first.wait_for(timeout=60_000)
    for _ in range(rnd.randint(2, 4)):
        page.get_by_role("button", name=re.compile(r"^Next")).first.click(timeout=30_000)
        settle(page, 20_000)


DO = {"navigate": do_navigate, "module": do_module, "search": do_search, "message": do_message,
      "raise_hand": do_raise_hand, "profile": do_profile, "demo": do_demo}


def run_user(app_url, user, password, n_actions, seed, results):
    r = {"user": user, "steps": {}, "actions": [], "ok": False}
    base = app_url.rstrip("/")
    p = sync_playwright().start()
    browser = p.chromium.launch(headless=True)
    page = None
    try:
        page = browser.new_context(viewport={"width": 1280, "height": 900}).new_page()

        def on_response(resp):
            if resp.status >= 500 and "snowflakecomputing.app" in resp.url:
                with lock:
                    errors5xx.append({"user": user, "status": resp.status, "path": re.sub(r"\?.*", "", resp.url.split(".app", 1)[-1])[:80]})
        page.on("response", on_response)

        t = time.time()
        page.goto(base, wait_until="domcontentloaded", timeout=120_000)
        page.get_by_label("Username", exact=False).fill(user, timeout=60_000)
        page.get_by_label("Password", exact=False).fill(password)
        page.get_by_role("button", name="Sign in", exact=False).click()
        page.wait_for_url(lambda u: "snowflakecomputing.app" in u and "login" not in u.lower() and "oauth" not in u.lower(), timeout=120_000)
        r["steps"]["sign_in_s"] = round(time.time() - t, 1)

        start = page.get_by_role("button", name="Start the lab")
        home = page.get_by_text("Choose your pathway", exact=False)
        start.or_(home).first.wait_for(timeout=90_000)
        settle(page, 60_000)
        try:
            start.wait_for(timeout=10_000)
        except PWTimeout:
            pass
        if start.count():
            page.get_by_placeholder("First name").fill("Test")
            page.get_by_placeholder("Last name").fill(f"Seat {user[-3:]}")
            page.get_by_placeholder("Work email").fill(f"test-{user.lower()}@example.com")
            start.click()
            start.wait_for(state="detached", timeout=90_000)
        home.first.wait_for(timeout=90_000)
        page.get_by_role("button", name=re.compile(r"^Messages")).first.wait_for(timeout=60_000)  # the bar appears once the seat is claimed
        r["steps"]["ready_s"] = round(time.time() - t, 1)

        rnd = random.Random(f"{seed}-{user}")
        # every attendee does at least one message and one profile save, then the rest at random
        plan = ["message", "profile"] + [rnd.choice(ACTIONS) for _ in range(max(0, n_actions - 2))]
        rnd.shuffle(plan)
        for name in plan:
            ts = time.time()
            a = {"action": name}
            try:
                DO[name](page, base, user, rnd)
                a["ok"] = True
            except Exception as e:
                a["ok"] = False
                a["error"] = str(e).splitlines()[0][:140]
                try:
                    page.screenshot(path=os.path.join(OUT, f"{user}_{name}_fail.png"))
                    page.keyboard.press("Escape")
                    page.goto(base, wait_until="domcontentloaded", timeout=60_000)
                except Exception:
                    pass
            a["s"] = round(time.time() - ts, 1)
            r["actions"].append(a)
        r["ok"] = True
    except Exception as e:
        r["error"] = str(e).splitlines()[0][:200]
        if page is not None:
            try:
                page.screenshot(path=os.path.join(OUT, f"{user}_fail.png"))
            except Exception:
                pass
    finally:
        browser.close()
        p.stop()
    results.append(r)


def pct(xs, q):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, round(q / 100 * (len(xs) - 1)))] if xs else None


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--app-url", required=True)
    a.add_argument("--users", required=True)
    a.add_argument("--wave-size", type=int, default=0)
    a.add_argument("--stagger", type=float, default=2)
    a.add_argument("--actions", type=int, default=10)
    a.add_argument("--seed", default="1")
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
        threads = [threading.Thread(target=run_user, args=(a.app_url, u, pw, a.actions, a.seed, results)) for u in wave]
        for th in threads:
            th.start()
            time.sleep(a.stagger)
        for th in threads:
            th.join()
        acts = [x for r in results for x in r["actions"]]
        print(f"wave {n}/{len(waves)} done: {sum(r['ok'] for r in results)}/{len(results)} browsers ok, "
              f"{sum(x['ok'] for x in acts)}/{len(acts)} actions ok, peak {peak['mb']} MB", file=sys.stderr, flush=True)
    stop.set()
    acts = [(x["action"], x) for r in results for x in r["actions"]]
    by = {}
    for name in ACTIONS:
        xs = [x for n, x in acts if n == name]
        if not xs:
            continue
        ok = [x["s"] for x in xs if x["ok"]]
        fails = {}
        for x in xs:
            if not x["ok"]:
                fails[x.get("error", "")[:90]] = fails.get(x.get("error", "")[:90], 0) + 1
        by[name] = {"n": len(xs), "ok": len(ok), "p50_s": pct(ok, 50), "p95_s": pct(ok, 95), "max_s": max(ok) if ok else None,
                    "failures": sorted(fails.items(), key=lambda e: -e[1])[:3]}
    summary = {"browsers": len(users), "browsers_ok": sum(r["ok"] for r in results), "minutes": round((time.time() - t0) / 60, 1),
               "peak_memory_mb_all_browsers": peak["mb"], "actions": len(acts), "actions_ok": sum(x["ok"] for _, x in acts),
               "app_5xx": len(errors5xx), "app_5xx_sample": errors5xx[:5], "by_action": by,
               "browser_errors": [{"user": r["user"], "error": r.get("error")} for r in results if not r["ok"]][:10]}
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
