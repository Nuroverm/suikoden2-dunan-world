#!/usr/bin/env python3
"""
根据 assets/portraits_108/manifest.json 与 data/stars_108.json
生成极简纯头像 JRPG 对话框正则产物（无全屏 Galgame 舞台，体积仅 ~15 KB）：
  - frontend/theater/dist/theater-regex.html
  - frontend/theater/dist/streaming-regex.html
"""

import json
import re
import subprocess
import tempfile
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "assets/portraits_108/manifest.json"
STARS_PATH = ROOT / "data/stars_108.json"
TEMPLATE_PATH = ROOT / "frontend/theater/ui/portrait-dialogue.html"
STREAMING_SRC = ROOT / "frontend/theater/core/streaming-template.html"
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

    char_map = {}
    for tid, info in manifest.items():
        name_cn = info["name_cn"]
        star = star_by_id.get(tid)
        color = PALETTE.get(tid, "#e6a83a" if (star and star["group"] == "天罡") else "#4aa8d8")
        tag = f"{star['star_cn']} · {star['role']}" if star else "杜南重要人物"
        avatar_rel = f"portraits_108/{info['file']}"

        for nm in [name_cn] + SHORT_ALIASES.get(name_cn, []):
            char_map[nm] = {"c": color, "t": tag, "a": avatar_rel}

    tpl = TEMPLATE_PATH.read_text(encoding="utf-8")
    html_out = (
        tpl.replace("/*__ASSET_BASE__*/", json.dumps(GITHUB_ASSET_BASE, ensure_ascii=False))
           .replace("/*__CHAR_MAP__*/", json.dumps(char_map, ensure_ascii=False))
    )

    # 安全护栏校验：禁止正则元字符 $1/$&/$/ 等，禁止字面量 </script>，并通过 node --check
    script_m = re.search(r"<script>([\s\S]*?)</script>", html_out)
    assert script_m, "Missing <script> in portrait-dialogue.html"
    js_code = script_m.group(1)
    assert not re.search(r"\$(?:[$&`'\d<])", js_code), "Unsafe $ replacement token in JS!"
    assert not re.search(r"</script", js_code, re.I), "Literal </script in JS!"

    with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as tf:
        tf.write(js_code)
        tmp_js = tf.name
    try:
        res = subprocess.run(["node", "--check", tmp_js], capture_output=True, text=True)
        assert res.returncode == 0, f"JS syntax error: {res.stderr}"
    finally:
        os.remove(tmp_js)

    regex_wrapped = "```html\n" + html_out.strip() + "\n```"
    (THEATER_DIST / "theater-regex.html").write_text(regex_wrapped, encoding="utf-8")
    (THEATER_DIST / "streaming-regex.html").write_text(
        "```html\n<div style=\"padding:10px 14px;border-radius:10px;background:rgba(14,22,44,.9);border:1px solid rgba(230,168,58,.35);color:#f3ebd8;font-size:12.5px;\">✨ 对话框加载中…</div>\n```",
        encoding="utf-8",
    )
    print(f"[PORTRAIT DIALOGUE OK] {len(char_map)} characters | size = {len(regex_wrapped)} chars (JS syntax OK)")


if __name__ == "__main__":
    main()
