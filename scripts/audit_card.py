import glob
import json
import re
from pathlib import Path

legacy_terms = [
    "宿命双星",
    "双星羁绊",
    "命运分歧度",
    "始源共鸣度",
    "黑刃侵蚀",
    "核心同伴关系",
    "故事章节",
    "管道配置",
    "开局起点",
    "预设名场面解锁",
]

print("=== 1. LEGACY FIELD SCAN ===")
hits = 0
for pattern in [
    "card/*",
    "data/*",
    "worldbook/*.json",
    "frontend/dunan_hud.html",
    "scripts/build_card.py",
    "scripts/tavern_helper_engine.js",
]:
    for f in sorted(glob.glob(pattern)):
        txt = Path(f).read_text(encoding="utf-8")
        for term in legacy_terms:
            if term in txt:
                # Ignore narrative title '宿命双星' in prose only if noted, still report all!
                print(f'  [FOUND] {f}: "{term}"')
                hits += 1
if hits == 0:
    print("  [CLEAN] 0 legacy field references found!")

print("\n=== 2. REGION & STAR ID CONSISTENCY ===")
world = json.loads(Path("data/dunan_world.json").read_text(encoding="utf-8"))
stars = json.loads(Path("data/stars_108.json").read_text(encoding="utf-8"))["stars"]
world_rids = {r["id"] for r in world["regions"]}
star_ids = {s["id"] for s in stars}

hud = Path("frontend/dunan_hud.html").read_text(encoding="utf-8")
reg_sec = hud[hud.index("const REGIONS = [") : hud.index("const HQ_FACILITIES = [")]
hud_rids = set(re.findall(r'id:\s*"([a-z0-9_]+)"', reg_sec))
print(f"  world_rids={len(world_rids)}, hud_rids={len(hud_rids)}, diff={world_rids ^ hud_rids}")

bad_star_regions = [(s["id"], s["region_id"]) for s in stars if s["region_id"] not in world_rids]
print(f"  Stars with unknown region_id ({len(bad_star_regions)}): {bad_star_regions[:10]}")

unite_sec = hud[hud.index("const UNITE_ATTACKS = [") : hud.index("const FALLBACK_STARS = [")]
bad_unite = []
for mlist in re.findall(r"members:\s*\[([^\]]+)\]", unite_sec):
    for mid in re.findall(r'"([^"]+)"', mlist):
        if mid not in star_ids:
            bad_unite.append(mid)
print(f"  Unite attacks unknown star IDs: {bad_unite}")

# Check greetings initPatch IDs
greetings = json.loads(Path("card/greetings.json").read_text(encoding="utf-8"))["greetings"]
for g in greetings:
    patch = g.get("initPatch", {})
    loc = patch.get("利奥", {}).get("所在地ID")
    if loc and loc not in world_rids:
        print(f"  [BAD] greeting {g['id']} unknown region {loc}")
    for sid in patch.get("宿星石板", {}).get("已招募ID", []):
        if sid not in star_ids:
            print(f"  [BAD] greeting {g['id']} unknown star {sid}")

print("\n=== 3. HUD DOM ID BINDING CHECK ===")
html_part = hud[: hud.index("<script>")]
js_part = hud[hud.index("<script>") :]
html_ids = set(re.findall(r'id="([^"]+)"', html_part))
js_ids = set(re.findall(r'getElementById\("([^"]+)"\)', js_part))
print(f"  JS getElementById missing in HTML: {js_ids - html_ids}")
