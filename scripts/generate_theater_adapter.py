#!/usr/bin/env python3
"""
根据 assets/portraits_108/manifest.json 与 data/stars_108.json
自动生成 frontend/theater/adapters/suikoden2-adapter.js，
并调用 frontend/theater/build-frontend.mjs 编译通过三道安全护栏的正文小剧场正则产物。
"""

import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "assets/portraits_108/manifest.json"
STARS_PATH = ROOT / "data/stars_108.json"
ADAPTER_OUT = ROOT / "frontend/theater/adapters/suikoden2-adapter.js"
THEATER_DIST = ROOT / "frontend/theater/dist"
THEATER_DIST.mkdir(parents=True, exist_ok=True)

GITHUB_ASSET_BASE = "https://testingcf.jsdelivr.net/gh/Nuroverm/suikoden2-dunan-world@main/assets"

PALETTE = {
    "riliu": "#e6a83a",
    "jowy": "#4aa8d8",
    "nanami": "#e87a64",
    "viktor": "#d96b38",
    "flik": "#3d8fd6",
    "shu": "#7c94b8",
    "apple": "#5eb089",
    "luc": "#4bbd82",
    "luca": "#c93838",
    "camus": "#d64545",
    "miklotov": "#4287d6",
    "clive": "#6e7f9e",
    "georg": "#8e6ec9",
    "sierra": "#9e5ec9",
    "ridley": "#b88246",
    "chaco": "#55b5c9",
    "hai_yo": "#e08e36",
    "richmond": "#b89c52",
}

SHORT_ALIASES = {
    "乔伊·阿特雷德斯": ["乔伊"],
    "卢卡·布莱特": ["卢卡"],
    "格奥尔格·普莱姆": ["格奥尔格"],
}


def main():
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    stars = json.loads(STARS_PATH.read_text(encoding="utf-8"))["stars"]
    star_by_id = {s["id"]: s for s in stars}

    avatar_colors = {}
    circle_tags = {}
    preset_chars = {}

    for tid, info in manifest.items():
        name_cn = info["name_cn"]
        star = star_by_id.get(tid)
        color = PALETTE.get(tid, "#e6a83a" if (star and star["group"] == "天罡") else "#4aa8d8")
        tag = f"{star['star_cn']} · {star['role']}" if star else "杜南重要人物"
        avatar_rel = f"portraits_108/{info['file']}"

        names_to_register = [name_cn] + SHORT_ALIASES.get(name_cn, [])
        for nm in names_to_register:
            avatar_colors[nm] = color
            circle_tags[nm] = tag
            preset_chars[nm] = {
                "color": color,
                "avatar": avatar_rel,
                "sprite": avatar_rel,
                "scale": 1.0,
                "offsetX": 0,
                "offsetY": 0,
            }

    adapter_obj = {
        "id": "suikoden2-dunan-world",
        "storageKey": "suikoden2_dunan_theater_v1",
        "globalVarKey": "suikoden2_dunan_media_v1",
        "syncEvent": "suikoden2:media-config-updated",
        "defaultAssetBaseUrl": GITHUB_ASSET_BASE,
        "defaultBackdrop": "04_世界观_纹章_地图与封面/Dunan (S2 HDR map).png",
        "backdrops": [
            {
                "id": "bg_campfire",
                "file": "00_现代画风精选_动画与STAR_LEAP/01_官方TV动画_2026/Suikoden The Anime (First Visual).jpg",
                "keywords": ["篝火", "营地", "星空", "夜风", "独角兽"],
            },
            {
                "id": "bg_cliff_moon",
                "file": "00_现代画风精选_动画与STAR_LEAP/01_官方TV动画_2026/Suikoden The Anime (Second Visual).jpg",
                "keywords": ["断崖", "天山峠", "悬崖", "满月", "刻痕", "约定"],
            },
            {
                "id": "bg_muse_sunset",
                "file": "04_世界观_纹章_地图与封面/Waiting outside Muse City (Remaster).jpg",
                "keywords": ["缪斯", "城门", "夕阳", "黄昏", "落日", "石桥"],
            },
            {
                "id": "bg_dunan_map",
                "file": "04_世界观_纹章_地图与封面/Dunan (S2 HDR map).png",
                "keywords": ["北窗", "议事厅", "杜南", "大地图", "拉达特", "双河", "绿山", "亭托"],
            },
        ],
        "themeTokens": {
            "--sz-blue": "#e6a83a",
            "--sz-blue-light": "#f4c96b",
            "--sz-blue-soft": "#192544",
            "--wood": "#c99b4a",
            "--wood-bg": "#0b1224",
            "--danger": "#e05656",
            "--ink": "#f3ebd8",
            "--muted": "#93a4c3",
            "--line": "#2c3d66",
            "--card": "#121c36",
        },
        "avatarColors": avatar_colors,
        "circleTags": circle_tags,
        "presetCharacters": preset_chars,
    }

    js_code = (
        "(function () {\n"
        "  'use strict';\n"
        "  window.__THEATER_ADAPTER__ = "
        + json.dumps(adapter_obj, ensure_ascii=False, indent=2)
        + ";\n"
        "})();\n"
    )
    ADAPTER_OUT.write_text(js_code, encoding="utf-8")
    print(f"[ADAPTER OK] Wrote {ADAPTER_OUT} ({len(preset_chars)} character entries)")

    # 通过 st-galgame-theater 的 build-frontend.mjs 编译并跑三道安全护栏
    node_script = """
    import fs from 'node:fs';
    import path from 'node:path';
    import { buildTheaterRegexHtml, readStreamingTemplateHtml } from './frontend/theater/build-frontend.mjs';

    const theaterHtml = buildTheaterRegexHtml({
      adapterPath: path.resolve('./frontend/theater/adapters/suikoden2-adapter.js'),
      remoteAssets: true
    });
    const streamingHtml = readStreamingTemplateHtml();

    fs.writeFileSync('./frontend/theater/dist/theater-regex.html', theaterHtml, 'utf8');
    fs.writeFileSync('./frontend/theater/dist/streaming-regex.html', streamingHtml, 'utf8');
    console.log('[THEATER BUILD OK] theater-regex.html =', theaterHtml.length, 'chars | streaming-regex.html =', streamingHtml.length, 'chars');
    """
    res = subprocess.run(["node", "--input-type=module", "-e", node_script], cwd=str(ROOT), capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"Theater build failed:\n{res.stderr}")
    print(res.stdout.strip())


if __name__ == "__main__":
    main()
