#!/usr/bin/env python3
"""
从 Gensopedia (MediaWiki API) 批量检索并下载《幻想水浒传 II》2025 HD 重制版全员游戏头像
输出：
  assets/portraits_108/<id>.webp   (轻量化高清 WebP 头像，适合 jsDelivr CDN 秒开)
  assets/portraits_108/manifest.json
"""

import io
import json
import re
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "portraits_108"
OUT_DIR.mkdir(parents=True, exist_ok=True)

API = "https://gensopedia.org/api.php"
HEADERS = {"User-Agent": "CardwrightSuikoden2PortraitFetcher/1.0 (https://github.com/Nuroverm)"}

# 特殊英文名映射（stars_108.json 的 name_en -> Gensopedia 文件名前缀）
NAME_ALIASES = {
    "riliu": ["Hero", "Riou"],
    "jowy": ["Jowy"],
    "long_chan_chan": ["L.C. Chan", "Long Chan-Chan", "LC Chan"],
    "hai_yo": ["Hai Yo"],
    "tai_ho": ["Tai Ho"],
    "yam_koo": ["Yam Koo"],
    "tessia_tessai": ["Tessai"],
    "tessai": ["Tessai"],
    "chaco": ["Chaco"],
    "sid": ["Sid"],
    "gengen": ["Gengen"],
    "gabocha": ["Gabocha"],
    "mukumuku": ["Mukumuku"],
    "makumaku": ["Makumaku"],
    "mikumiku": ["Mikumiku"],
    "mekumeku": ["Mekumeku"],
    "mokumoku": ["Mokumoku"],
    "shiro": ["Shiro"],
    "siegfried": ["Siegfried"],
    "feather": ["Feather"],
    "abizboah": ["Abizboah"],
    "rulodia": ["Rulodia"],
    "chuchara": ["Chuchara"],
    "georg": ["Georg", "Georg Prime"],
    "camus": ["Camus"],
    "miklotov": ["Miklotov"],
    "clive": ["Clive"],
    "killey": ["Killey"],
    "lorelai": ["Lorelai"],
    "viki": ["Viki"],
    "jeane": ["Jeane"],
    "luc": ["Luc"],
    "pesmerga": ["Pesmerga"],
    "sierra": ["Sierra"],
    "kahn": ["Kahn"],
    "bob": ["Bob"],
    "bolgan": ["Bolgan"],
    "eilie": ["Eilie"],
    "rina": ["Rina"],
    "ricky": ["Rikimaru"],
    "rikimaru": ["Rikimaru"],
    "kinnison": ["Kinnison"],
    "tsai": ["Tsai"],
    "zamza": ["Zamza"],
    "hannah": ["Hanna"],
    "hanna": ["Hanna"],
    "millie": ["Millie"],
    "meg": ["Meg"],
    "gadget": ["Gadget"],
    "tengaar": ["Tengaar"],
    "hix": ["Hix"],
    "futch": ["Futch"],
    "humphrey": ["Humphrey"],
    "valeria": ["Valeria"],
    "kasumi": ["Kasumi"],
    "sheena": ["Sheena"],
    "leona": ["Leona"],
    "barbara": ["Barbara"],
    "richmond": ["Richmond"],
    "apple": ["Apple"],
    "shu": ["Shu"],
    "nanami": ["Nanami"],
    "viktor": ["Viktor"],
    "flik": ["Flik"],
    "freed_y": ["Freed Y", "Freed"],
    "yoshino": ["Yoshino"],
    "tuta": ["Tuta"],
    "huan": ["Huan"],
    "alex": ["Alex"],
    "hilda": ["Hilda"],
    "genshu": ["Genshu"],
    "tetsu": ["Tetsu"],
    "taki": ["Taki"],
    "yamane": ["Yuzu"],
    "yuzu": ["Yuzu"],
    "teresa": ["Teresa"],
    "shin": ["Shin"],
    "nina": ["Nina"],
    "jude": ["Jude"],
    "wakaba": ["Wakaba"],
    "badeaux": ["Badeaux"],
    "karen": ["Karen"],
    "oulan": ["Oulan"],
    "adlai": ["Adlai"],
    "gantetsu": ["Gantetsu"],
    "annallee": ["Annallee"],
    "alberto": ["Alberto"],
    "pico": ["Pico"],
    "hoi": ["Hoi"],
    "ridley": ["Ridley"],
    "boris": ["Boris"],
    "kiba": ["Kiba"],
    "klaus": ["Klaus"],
    "hauser": ["Hauser"],
    "jess": ["Jess"],
    "gilbert": ["Gilbert"],
    "stallion": ["Stallion"],
    "hans": ["Hans"],
    "tony": ["Tony"],
    "gordon": ["Gordon"],
    "lebante": ["Lebrante"],
    "lebrante": ["Lebrante"],
    "raura": ["Raura"],
    "emilia": ["Emilia"],
    "marlowe": ["Marlowe"],
    "mazus": ["Mazus"],
    "mondo": ["Mondo"],
    "sasuke": ["Sasuke"],
    "koyu": ["Koyu"],
    "lo_wen": ["Lo Wen"],
    "gijimu": ["Gijimu"],
    "tomo": ["Tomo"],
    "chaco": ["Chaco"],
    "ayda": ["Ayda"],
    "simone": ["Simone"],
    "vincent": ["Vincent"],
    "maki": ["Mukumuku"],
    "chico": ["Chaco"],
    "amanda": ["Amada"],
    "amada": ["Amada"],
    "connell": ["Connell"],
    "shilo": ["Shilo"],
    "templeton": ["Templeton"],
    "fitcher": ["Fitcher"],
    "mcDohl": ["McDohl", "Tir"],
}

EXTRA_NPCS = [
    {"id": "luca", "name_cn": "卢卡·布莱特", "name_en": "Luca"},
    {"id": "jillia", "name_cn": "吉莉亚", "name_en": "Jillia"},
    {"id": "anabelle", "name_cn": "安娜贝尔", "name_en": "Anabelle"},
    {"id": "pilika", "name_cn": "皮莉卡", "name_en": "Pilika"},
    {"id": "leknaat", "name_cn": "蕾克娜特", "name_en": "Leknaat"},
    {"id": "neclord", "name_cn": "涅克洛德", "name_en": "Neclord"},
    {"id": "rowd", "name_cn": "罗德", "name_en": "Rowd"},
    {"id": "culgan", "name_cn": "库尔干", "name_en": "Culgan"},
    {"id": "seed", "name_cn": "西德", "name_en": "Seed"},
    {"id": "leon", "name_cn": "莱昂", "name_en": "Leon"},
    {"id": "sasarai", "name_cn": "萨萨拉伊", "name_en": "Sasarai"},
    {"id": "yuber", "name_cn": "尤巴", "name_en": "Yuber"},
    {"id": "elza", "name_cn": "艾尔扎", "name_en": "Elza"},
    {"id": "gorudo", "name_cn": "戈尔多", "name_en": "Gorudo"},
    {"id": "gustav", "name_cn": "古斯塔夫", "name_en": "Gustav"},
    {"id": "granmeyer", "name_cn": "格兰梅尔", "name_en": "Granmeyer"},
]


def api_get(params: dict) -> dict:
    url = API + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


def list_all_s2_hdr_portraits() -> dict:
    """分页拉取 Gensopedia 上所有包含 '(S2 HDR portrait)' 的文件"""
    found = {}
    sroffset = 0
    while True:
        data = api_get({
            "action": "query",
            "list": "search",
            "srsearch": '"S2 HDR portrait"',
            "srnamespace": 6,
            "srlimit": 50,
            "sroffset": sroffset,
            "format": "json",
        })
        hits = data.get("query", {}).get("search", [])
        if not hits:
            break
        for h in hits:
            title = h["title"]  # e.g. "File:Viktor (S2 HDR portrait).png"
            m = re.match(r"^File:(.+?)\s*\(S2 HDR portrait\)(?:\s*\d*)?\.(png|jpg|jpeg|webp)$", title, re.I)
            if m:
                base_name = m.group(1).strip()
                key = base_name.lower()
                # 优先选无数字后缀的主头像
                if key not in found or not re.search(r"\)\s*\d+\.", title):
                    found[key] = title
        cont = data.get("continue", {})
        if "sroffset" in cont:
            sroffset = cont["sroffset"]
        else:
            break
    return found


def fetch_image_urls(file_titles: list[str]) -> dict:
    """批量通过 imageinfo 获取原图下载直链（每次 40 个）"""
    urls = {}
    for i in range(0, len(file_titles), 40):
        batch = file_titles[i : i + 40]
        data = api_get({
            "action": "query",
            "titles": "|".join(batch),
            "prop": "imageinfo",
            "iiprop": "url",
            "format": "json",
        })
        for page in data.get("query", {}).get("pages", {}).values():
            title = page.get("title")
            ii = page.get("imageinfo")
            if title and ii and ii[0].get("url"):
                urls[title] = ii[0]["url"]
    return urls


def download_and_convert(item_id: str, url: str) -> tuple[str, bool, str]:
    out_path = OUT_DIR / f"{item_id}.webp"
    if out_path.exists() and out_path.stat().st_size > 1024:
        return item_id, True, "cached"
    try:
        req = urllib.request.Request(url, headers=HEADERS)
        with urllib.request.urlopen(req, timeout=20) as r:
            raw = r.read()
        im = Image.open(io.BytesIO(raw)).convert("RGBA")
        im.thumbnail((256, 256), Image.Resampling.LANCZOS)
        im.save(out_path, format="WEBP", quality=88, method=6)
        return item_id, True, f"{out_path.stat().st_size}B"
    except Exception as e:
        return item_id, False, str(e)


def norm_key(name: str) -> str:
    return re.sub(r"[^a-z0-9 ]+", "", name.lower()).strip()


def main():
    stars = json.loads((ROOT / "data/stars_108.json").read_text(encoding="utf-8"))["stars"]
    all_targets = [
        {"id": s["id"], "name_cn": s["name_cn"], "name_en": s["name_en"], "group": s["group"], "star_cn": s["star_cn"]}
        for s in stars
    ] + [
        {"id": n["id"], "name_cn": n["name_cn"], "name_en": n["name_en"], "group": "NPC", "star_cn": "核心人物"}
        for n in EXTRA_NPCS
    ]

    print("[1/3] Querying Gensopedia MediaWiki API for S2 HDR portraits...")
    catalog = list_all_s2_hdr_portraits()
    norm_catalog = {norm_key(k): v for k, v in catalog.items()}
    print(f"      Found {len(catalog)} S2 HDR portrait files on Gensopedia.")

    matched = {}
    missing = []
    for t in all_targets:
        tid = t["id"]
        candidates = []
        if tid in NAME_ALIASES:
            candidates.extend(NAME_ALIASES[tid])
        candidates.append(t["name_en"])
        # 也尝试名字第一个词（如 "Georg Prime" -> "Georg"）
        first_word = t["name_en"].split()[0]
        if first_word not in candidates:
            candidates.append(first_word)

        hit_title = None
        for cand in candidates:
            ck = cand.lower()
            nk = norm_key(cand)
            if ck in catalog:
                hit_title = catalog[ck]
                break
            if nk in norm_catalog:
                hit_title = norm_catalog[nk]
                break

        if hit_title:
            matched[tid] = {"target": t, "title": hit_title}
        else:
            missing.append(t)

    print(f"[2/3] Matched {len(matched)} / {len(all_targets)} characters! Missing: {len(missing)}")
    if missing:
        print("      Missing sample:", [(m["id"], m["name_en"], m["name_cn"]) for m in missing[:15]])

    # 第二轮：对未命中的角色，直接构造 File:<Name> (S2 HDR portrait).png 批量查询 imageinfo
    if missing:
        print(f"[2.5/3] Direct lookup for {len(missing)} remaining characters...")
        cand_to_tid = {}
        direct_titles = []
        for t in missing:
            tid = t["id"]
            cands = list(NAME_ALIASES.get(tid, [])) + [t["name_en"], t["name_en"].split()[0]]
            # 常见拼写兜底
            if tid == "sigfried":
                cands.append("Siegfried")
            if tid == "riliu":
                cands.append("Hero")
            for c in dict.fromkeys(cands):
                ft = f"File:{c} (S2 HDR portrait).png"
                direct_titles.append(ft)
                cand_to_tid.setdefault(ft, tid)
                # 也试带序号 2 的或 PS1 portrait
        direct_urls = fetch_image_urls(list(dict.fromkeys(direct_titles)))
        still_missing = []
        for t in missing:
            tid = t["id"]
            cands = list(NAME_ALIASES.get(tid, [])) + [t["name_en"], t["name_en"].split()[0]]
            if tid == "sigfried":
                cands.append("Siegfried")
            hit = None
            for c in dict.fromkeys(cands):
                ft = f"File:{c} (S2 HDR portrait).png"
                if ft in direct_urls:
                    hit = ft
                    break
            if hit:
                matched[tid] = {"target": t, "title": hit}
            else:
                still_missing.append(t)
        missing = still_missing
        print(f"        After direct lookup: Matched {len(matched)} / {len(all_targets)}! Still missing: {len(missing)}")
        if missing:
            print("        Still missing:", [(m["id"], m["name_en"], m["name_cn"]) for m in missing])

    titles = list({v["title"] for v in matched.values()})
    url_map = fetch_image_urls(titles)
    print(f"[3/3] Downloading & converting {len(matched)} portraits to WebP (256px)...")

    ok_count = 0
    fail_list = []
    manifest = {}

    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = []
        for tid, info in matched.items():
            url = url_map.get(info["title"])
            if not url:
                fail_list.append((tid, "no_url"))
                continue
            futs.append(ex.submit(download_and_convert, tid, url))
        for fut in as_completed(futs):
            tid, ok, msg = fut.result()
            if ok:
                ok_count += 1
                t = matched[tid]["target"]
                manifest[tid] = {
                    "id": tid,
                    "name_cn": t["name_cn"],
                    "name_en": t["name_en"],
                    "file": f"{tid}.webp",
                    "source_title": matched[tid]["title"],
                }
            else:
                fail_list.append((tid, msg))

    manifest_path = OUT_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n[DONE] Saved {ok_count} portraits to {OUT_DIR}")
    print(f"       Failed: {len(fail_list)} | Unmatched: {len(missing)}")
    if fail_list:
        print("       Fail details:", fail_list[:10])


if __name__ == "__main__":
    main()
