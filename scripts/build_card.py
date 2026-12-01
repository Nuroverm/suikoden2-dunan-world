#!/usr/bin/env python3
"""
《幻想水浒传 II：杜南大世界》SillyTavern V2/V3 角色卡全自动打包脚本
产物：
  1. dist/幻想水浒传2_杜南大世界.json        (标准 V2/V3 角色卡 JSON，内置 63 条世界书 + 正则脚本)
  2. dist/幻想水浒传2_杜南大世界.png         (标准酒馆 PNG 角色卡，内嵌 chara + ccv3 双元数据块)
  3. dist/worldbook_full_63.json             (可独立导入的 SillyTavern World Info 世界书)
"""

import base64
import glob
import io
import json
import os
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
DIST.mkdir(parents=True, exist_ok=True)

COVER_CANDIDATES = [
    ROOT / "assets/00_现代画风精选_动画与STAR_LEAP/01_官方TV动画_2026/Suikoden The Anime (Fourth Visual).jpeg",
    ROOT / "assets/01_男主_利奥_Riou/Hero II (Illustration).png",
    ROOT / "assets/01_男主_利奥_Riou/Hero II (S2 character art).png",
]


def load_text(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def load_json(rel: str):
    return json.loads(load_text(rel))


def build_character_book():
    wb_files = sorted(glob.glob(str(ROOT / "worldbook/*.json")))
    entries = []
    standalone_entries = {}
    idx = 0
    for fpath in wb_files:
        mod = json.loads(Path(fpath).read_text(encoding="utf-8"))
        for e in mod.get("entries", []):
            is_const = bool(e.get("constant", False))
            keys = e.get("keys", [])
            order = int(e.get("order", 50))
            entry_v2 = {
                "id": idx,
                "keys": keys,
                "secondary_keys": [],
                "comment": e.get("comment", e.get("uid", f"entry_{idx}")),
                "content": e.get("content", ""),
                "constant": is_const,
                "selective": False,
                "insertion_order": order,
                "enabled": True,
                "position": "before_char" if is_const else "after_char",
                "use_regex": False,
                "extensions": {
                    "position": 0 if is_const else 1,
                    "exclude_recursion": False,
                    "display_index": idx,
                    "probability": 100,
                    "useProbability": True,
                    "depth": 4,
                    "selectiveLogic": 0,
                    "group": mod.get("module", "dunan"),
                    "uid": e.get("uid", f"entry_{idx}"),
                },
            }
            entries.append(entry_v2)

            standalone_entries[str(idx)] = {
                "uid": idx,
                "key": keys,
                "keysecondary": [],
                "comment": entry_v2["comment"],
                "content": entry_v2["content"],
                "constant": is_const,
                "selective": False,
                "order": order,
                "position": 0 if is_const else 1,
                "disable": False,
                "excludeRecursion": False,
                "probability": 100,
                "useProbability": True,
                "depth": 4,
                "group": mod.get("module", "dunan"),
            }
            idx += 1

    character_book = {
        "name": "幻想水浒传II·杜南大世界完整世界书 (63条)",
        "description": "杜南大陆23城邦、太阳历编年史、27真之纹章、六大势力、百八宿星群像、六大秘境、跑商/料理/城建/单挑系统与8大可改写史诗章节。",
        "scan_depth": 4,
        "token_budget": 2048,
        "recursive_scanning": True,
        "extensions": {},
        "entries": entries,
    }
    standalone_wi = {"entries": standalone_entries}
    return character_book, standalone_wi


def build_embedded_map_data_uri() -> str:
    from PIL import Image
    map_path = ROOT / "assets/04_世界观_纹章_地图与封面/Dunan (S2 HDR map).png"
    img = Image.open(map_path).convert("RGB")
    img.thumbnail((960, 540), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=82, method=6)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/webp;base64,{b64}"


def build_hud_loader_html() -> str:
    hud_html = load_text("frontend/dunan_hud.html")
    # 将本地相对路径的杜南大地图直接内联为高清 WebP Data URI，导入酒馆后离线也能完美显示！
    map_uri = build_embedded_map_data_uri()
    hud_html = hud_html.replace(
        "../assets/04_世界观_纹章_地图与封面/Dunan (S2 HDR map).png",
        map_uri,
    )
    b64 = base64.b64encode(hud_html.encode("utf-8")).decode("ascii")
    return (
        "```\n"
        "<head></head><body>\n"
        "<script type=\"module\">\n"
        f"const html = new TextDecoder().decode(Uint8Array.from(atob(\"{b64}\"), c => c.charCodeAt(0)));\n"
        "const page = new DOMParser().parseFromString(html, 'text/html');\n"
        "const scripts = [...page.querySelectorAll('script')];\n"
        "scripts.forEach(n => n.remove());\n"
        "document.head.append(...page.head.childNodes);\n"
        "document.body.append(...page.body.childNodes);\n"
        "for (const n of scripts) {\n"
        "  const s = document.createElement('script');\n"
        "  for (const a of n.attributes) s.setAttribute(a.name, a.value);\n"
        "  s.textContent = n.textContent;\n"
        "  document.head.append(s);\n"
        "}\n"
        "</script>\n"
        "</body>\n"
        "```"
    )


def build_regex_scripts():
    rules = []
    streaming_path = ROOT / "frontend/theater/dist/streaming-regex.html"
    theater_path = ROOT / "frontend/theater/dist/theater-regex.html"
    if streaming_path.exists() and theater_path.exists():
        rules.extend([
            {
                "id": "dunan_theater_streaming",
                "scriptName": "[流式] 杜南小剧场生成中",
                "findRegex": r"/<Theater(?:\s+[^>]*)?>(?![\s\S]*<\/Theater>)([\s\S]*)$/gi",
                "replaceString": streaming_path.read_text(encoding="utf-8"),
                "trimStrings": [],
                "placement": [2],
                "disabled": False,
                "markdownOnly": True,
                "promptOnly": False,
                "runOnEdit": True,
                "substituteRegex": 0,
                "minDepth": None,
                "maxDepth": None,
            },
            {
                "id": "dunan_theater_render",
                "scriptName": "[界面] 杜南小剧场与头像对话框演出",
                "findRegex": r"/<Theater[^>]*>([\s\S]*?)<\/Theater>/gi",
                "replaceString": theater_path.read_text(encoding="utf-8"),
                "trimStrings": [],
                "placement": [2],
                "disabled": False,
                "markdownOnly": True,
                "promptOnly": False,
                "runOnEdit": True,
                "substituteRegex": 0,
                "minDepth": None,
                "maxDepth": None,
            },
        ])

    rules.extend([
        {
            "id": "dunan_hud_render",
            "scriptName": "[界面] 杜南大世界游戏 HUD 渲染",
            "findRegex": r"/<StatusPlaceHolderImpl\s*\/>/g",
            "replaceString": build_hud_loader_html(),
            "trimStrings": [],
            "placement": [2],
            "disabled": False,
            "markdownOnly": True,
            "promptOnly": False,
            "runOnEdit": True,
            "substituteRegex": 0,
            "minDepth": None,
            "maxDepth": None,
        },
        {
            "id": "dunan_hide_update_block",
            "scriptName": "[隐藏] 隐藏 MVU 状态增量块",
            "findRegex": r"/<update>[\s\S]*?<\/update>/g",
            "replaceString": "",
            "trimStrings": [],
            "placement": [2],
            "disabled": False,
            "markdownOnly": True,
            "promptOnly": False,
            "runOnEdit": True,
            "substituteRegex": 0,
            "minDepth": None,
            "maxDepth": None,
        },
    ])
    return rules


def build_card_payload():
    core_md = load_text("card/character_core.md")
    greetings_data = load_json("card/greetings.json")["greetings"]
    initvar_yaml = load_text("data/initvar.yaml")
    helper_js = load_text("scripts/tavern_helper_engine.js")
    character_book, standalone_wi = build_character_book()
    regex_scripts = build_regex_scripts()

    def format_greeting(g):
        patch_json = json.dumps(g.get("initPatch", {}), ensure_ascii=False)
        return f"{g['text']}\n\n<StatusPlaceHolderImpl/>\n<update>\n{patch_json}\n</update>"

    first_mes = format_greeting(greetings_data[0])
    alt_greetings = [format_greeting(g) for g in greetings_data[1:]]

    data_block = {
        "name": "幻想水浒传II：杜南大世界",
        "description": core_md,
        "personality": "宏大奇幻开放世界史诗 × 少年青春恋爱 × 爱恨交加的辉盾与黑刃宿命群像（男同向 · 零门槛新手友好）",
        "scenario": "太阳历460年杜南大陆，23座城邦、六大势力、27真之纹章与108宿星鲜活运转。玩家扮演少年利奥，自由探索、跑商、招揽百八星、建设北窗古城，并在青春悸动与爱恨拉扯间改写命运。",
        "first_mes": first_mes,
        "mes_example": "",
        "creator_notes": (
            "《幻想水浒传 II：杜南大世界 · 辉盾与黑刃的物语》杯赛大世界特化版。\n"
            "- 世界书：8大模块 63条（1条常驻 + 62条精准绿灯触发，总正文近3万字）\n"
            "- 前端 HUD：内置 23 城杜南大地图、全员 108 宿星石板、四拍核心循环与情境指令盘（探索/单挑/军团战/料理对决）\n"
            "- 零门槛防剧透：没玩过原作也能轻松沉浸，附带 4 种开场白自由切换。\n"
            "- 建议开启酒馆助手（Tavern-Helper）以自动渲染游戏 HUD。"
        ),
        "system_prompt": "",
        "post_history_instructions": (
            "严禁替 {{user}}（利奥）抢话或代做决定；严禁使用AI八股腔与腐向矫情套路；"
            "保持青春直率与爱恨交加的真实情感张力；主要角色对话务必用 <Theater>{角色名(情绪)} 台词</Theater> 触发游戏头像对话框（严禁代写利奥台词，不写L2D/站位指令）；"
            "每次回复末尾务必输出 <StatusPlaceHolderImpl/> 并紧随精简标准 JSON 的 <update> 增量块。"
        ),
        "alternate_greetings": alt_greetings,
        "character_book": character_book,
        "tags": [
            "大世界",
            "开放世界",
            "幻想水浒传2",
            "奇幻史诗",
            "108宿星",
            "男同向",
            "青春恋爱",
            "爱恨交加",
            "JRPG",
            "MVU",
        ],
        "creator": "Cardwright Studio",
        "character_version": "2.0.0-CupEdition",
        "extensions": {
            "talkativeness": "0.5",
            "fav": False,
            "world": character_book["name"],
            "regex_scripts": regex_scripts,
            "dunan_openworld": {
                "initvar_yaml": initvar_yaml,
                "tavern_helper_engine_js": helper_js,
                "greetings_meta": [
                    {"id": g["id"], "title": g["title"], "tag": g["tag"], "initPatch": g.get("initPatch", {})}
                    for g in greetings_data
                ],
            },
        },
    }

    card_v2_v3 = {
        "spec": "chara_card_v3",
        "spec_version": "3.0",
        "name": data_block["name"],
        "description": data_block["description"],
        "personality": data_block["personality"],
        "scenario": data_block["scenario"],
        "first_mes": data_block["first_mes"],
        "mes_example": data_block["mes_example"],
        "creatorcomment": data_block["creator_notes"],
        "tags": data_block["tags"],
        "data": data_block,
    }
    return card_v2_v3, standalone_wi


def make_png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)


def embed_chara_into_png(cover_path: Path, out_png: Path, card_json_str: str):
    try:
        from PIL import Image
    except ImportError as exc:
        raise RuntimeError("Pillow (PIL) is required to convert cover image to PNG") from exc

    img = Image.open(cover_path).convert("RGBA")
    max_side = 1024
    if max(img.size) > max_side:
        img.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    raw_png = buf.getvalue()
    assert raw_png[:8] == b"\x89PNG\r\n\x1a\n", "Invalid PNG header"

    # Insert both V2 'chara' and V3 'ccv3' tEXt chunks right before IEND
    b64_payload = base64.b64encode(card_json_str.encode("utf-8"))
    chara_chunk = make_png_chunk(b"tEXt", b"chara\x00" + b64_payload)
    ccv3_chunk = make_png_chunk(b"tEXt", b"ccv3\x00" + b64_payload)

    pos = 8
    out_parts = [raw_png[:8]]
    while pos < len(raw_png):
        length = struct.unpack(">I", raw_png[pos : pos + 4])[0]
        ctype = raw_png[pos + 4 : pos + 8]
        chunk_total = raw_png[pos : pos + 12 + length]
        if ctype == b"IEND":
            out_parts.append(chara_chunk)
            out_parts.append(ccv3_chunk)
        out_parts.append(chunk_total)
        pos += 12 + length

    out_png.write_bytes(b"".join(out_parts))


def main():
    cover = next((p for p in COVER_CANDIDATES if p.exists()), None)
    if cover is None:
        raise FileNotFoundError("No cover image found in assets/")

    card_obj, standalone_wi = build_card_payload()
    card_json_str = json.dumps(card_obj, ensure_ascii=False, indent=2)

    out_json = DIST / "幻想水浒传2_杜南大世界.json"
    out_png = DIST / "幻想水浒传2_杜南大世界.png"
    out_wi = DIST / "worldbook_full_63.json"

    out_json.write_text(card_json_str, encoding="utf-8")
    out_wi.write_text(json.dumps(standalone_wi, ensure_ascii=False, indent=2), encoding="utf-8")
    embed_chara_into_png(cover, out_png, card_json_str)

    print(f"[BUILD OK] Cover used: {cover.name}")
    print(f"[BUILD OK] JSON Card : {out_json} ({out_json.stat().st_size:,} B)")
    print(f"[BUILD OK] PNG  Card : {out_png} ({out_png.stat().st_size:,} B)")
    print(f"[BUILD OK] WorldBook : {out_wi} ({out_wi.stat().st_size:,} B)")


if __name__ == "__main__":
    main()
