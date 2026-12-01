#!/usr/bin/env python3
"""
《幻想水浒传 II：杜南大世界》角色卡全链路打包自动化测试套件
"""

import base64
import json
import os
import re
import struct
import subprocess
import tempfile
import zlib
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
PNG_PATH = DIST / "幻想水浒传2_杜南大世界.png"
JSON_PATH = DIST / "幻想水浒传2_杜南大世界.json"
WI_PATH = DIST / "worldbook_full_63.json"


def read_png_text_chunks(png_path: Path):
    raw = png_path.read_bytes()
    assert raw[:8] == b"\x89PNG\r\n\x1a\n", "Invalid PNG signature"
    pos = 8
    texts = {}
    while pos < len(raw):
        length = struct.unpack(">I", raw[pos : pos + 4])[0]
        ctype = raw[pos + 4 : pos + 8]
        cdata = raw[pos + 8 : pos + 8 + length]
        crc_stored = struct.unpack(">I", raw[pos + 8 + length : pos + 12 + length])[0]
        crc_calc = zlib.crc32(ctype + cdata) & 0xFFFFFFFF
        assert crc_stored == crc_calc, f"CRC mismatch in chunk {ctype}"
        if ctype == b"tEXt":
            k, v = cdata.split(b"\x00", 1)
            texts[k.decode("latin1")] = v
        pos += 12 + length
    return texts


def test_png_and_json_roundtrip():
    # 1. Pillow image validity
    with Image.open(PNG_PATH) as im:
        im.verify()
    with Image.open(PNG_PATH) as im:
        w, h = im.size
        assert w > 0 and h > 0
        print(f"[PASS] PNG image valid ({w}x{h}, {PNG_PATH.stat().st_size:,} B)")

    # 2. Extract chara & ccv3 chunks and compare with JSON
    chunks = read_png_text_chunks(PNG_PATH)
    assert "chara" in chunks, "Missing 'chara' V2 chunk"
    assert "ccv3" in chunks, "Missing 'ccv3' V3 chunk"

    card_from_json = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    card_from_chara = json.loads(base64.b64decode(chunks["chara"]).decode("utf-8"))
    card_from_ccv3 = json.loads(base64.b64decode(chunks["ccv3"]).decode("utf-8"))

    assert card_from_chara == card_from_json, "chara chunk != JSON file"
    assert card_from_ccv3 == card_from_json, "ccv3 chunk != JSON file"
    print("[PASS] PNG chara (V2) & ccv3 (V3) chunks match JSON losslessly")
    return card_from_json


def test_card_structure_and_worldbook(card):
    data = card["data"]
    assert card["spec"] == "chara_card_v3"
    assert len(data["description"]) > 2500, "Core description too short"

    # Greetings check (HUD placeholder + <Theater> dialogue block + <update> initPatch)
    all_greetings = [data["first_mes"]] + data["alternate_greetings"]
    assert len(all_greetings) == 4, f"Expected 4 greetings, got {len(all_greetings)}"
    for i, g in enumerate(all_greetings):
        assert "<StatusPlaceHolderImpl/>" in g, f"greeting[{i}] missing HUD placeholder"
        assert "<Theater>" in g and "</Theater>" in g, f"greeting[{i}] missing <Theater> block"
        assert "<update>" in g and "</update>" in g, f"greeting[{i}] missing <update> initPatch"
    print(f"[PASS] Greetings valid (4 greetings: all with <Theater> portrait dialogue + HUD + <update>)")

    # Worldbook check
    entries = data["character_book"]["entries"]
    assert len(entries) == 63, f"Expected 63 worldbook entries, got {len(entries)}"
    const_count = sum(1 for e in entries if e["constant"])
    green_count = len(entries) - const_count
    assert const_count == 1 and green_count == 62
    uids = [e["extensions"]["uid"] for e in entries]
    assert len(uids) == len(set(uids)), "Duplicate UIDs in character_book"
    for e in entries:
        if not e["constant"]:
            assert len(e["keys"]) > 0, f"Green-light entry {e['comment']} has empty keys"
    total_chars = sum(len(e["content"]) for e in entries)
    assert total_chars >= 28000, f"Worldbook content unexpectedly small: {total_chars}"
    print(f"[PASS] Character Book valid (63 entries: 1 constant + 62 green-light, {total_chars:,} chars)")

    # Standalone worldbook check
    wi = json.loads(WI_PATH.read_text(encoding="utf-8"))
    assert len(wi["entries"]) == 63
    print("[PASS] Standalone World Info JSON valid (63 entries)")


def test_embedded_regex_and_hud(card):
    scripts = card["data"]["extensions"]["regex_scripts"]
    assert len(scripts) >= 2
    hud_rule = next(r for r in scripts if r["id"] == "dunan_hud_render")
    hide_rule = next(r for r in scripts if r["id"] == "dunan_hide_update_block")

    # Test HUD regex against first_mes
    assert re.search(r"<StatusPlaceHolderImpl\s*/>", card["data"]["first_mes"])
    # Test update-hide regex
    sample = "正文内容。\n<StatusPlaceHolderImpl/>\n<update>\n世界时间: { 时段: '昼' }\n</update>"
    stripped = re.sub(r"<update>[\s\S]*?</update>", "", sample)
    assert "<update>" not in stripped and "正文内容。" in stripped

    # Decode Base64 HUD inside replaceString & syntax-check JS with Node
    m_b64 = re.search(r'atob\("([A-Za-z0-9+/=]+)"\)', hud_rule["replaceString"])
    assert m_b64, "Failed to find Base64 HUD payload in regex replaceString"
    decoded_hud = base64.b64decode(m_b64.group(1)).decode("utf-8")
    assert "幻想水浒传 II · 杜南大世界" in decoded_hud
    assert "乔伊·阿特雷德斯" in decoded_hud and "利奥" in decoded_hud
    assert "data:image/webp;base64," in decoded_hud, "Dunan map not embedded as data URI!"
    assert "../assets/04_世界观_纹章_地图与封面/Dunan (S2 HDR map).png" not in decoded_hud, "Relative map path still present!"

    m_js = re.search(r"<script>([\s\S]*?)</script>", decoded_hud)
    assert m_js, "No inline <script> in decoded HUD"
    with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as tf:
        tf.write(m_js.group(1))
        tmp = tf.name
    try:
        res = subprocess.run(["node", "--check", tmp], capture_output=True, text=True)
        assert res.returncode == 0, f"HUD JS syntax error: {res.stderr}"
    finally:
        os.remove(tmp)
    print(f"[PASS] Embedded Base64 HUD decoded ({len(decoded_hud):,} chars) & JS syntax check OK")


def test_engine_duel_logic():
    js_test = r"""
    global.window = {};
    require('./scripts/tavern_helper_engine.js');
    const { resolveDuelRound } = global.window.DunanEngine;
    const cases = [
      ['攻击', '舍身一击', '玩家克制破招'],
      ['舍身一击', '防御', '玩家克制破招'],
      ['防御', '攻击', '玩家克制破招'],
      ['攻击', '防御', '对手克制压制'],
      ['防御', '舍身一击', '对手克制压制'],
      ['舍身一击', '攻击', '对手克制压制'],
      ['攻击', '攻击', '平手互拼'],
      ['防御', '防御', '平手互拼'],
      ['舍身一击', '舍身一击', '平手互拼'],
    ];
    for (const [p, e, expected] of cases) {
      const out = resolveDuelRound(p, e);
      if (out.outcome !== expected) {
        throw new Error(`Mismatch for ${p} vs ${e}: got ${out.outcome}, expected ${expected}`);
      }
    }
    console.log('[PASS] Tavern-Helper Engine resolveDuelRound passed all 9 rock-paper-scissors cases');
    """
    res = subprocess.run(["node", "-e", js_test], cwd=str(ROOT), capture_output=True, text=True)
    assert res.returncode == 0, f"Engine unit test failed: {res.stderr}"
    print(res.stdout.strip())


def test_zero_loss_variable_replay(card):
    """Extract replayChatUpdates directly from packed HUD and test multi-turn zero-loss accumulation."""
    scripts = card["data"]["extensions"]["regex_scripts"]
    hud_rule = next(r for r in scripts if r["id"] == "dunan_hud_render")
    m_b64 = re.search(r'atob\("([A-Za-z0-9+/=]+)"\)', hud_rule["replaceString"])
    decoded_hud = base64.b64decode(m_b64.group(1)).decode("utf-8")
    m_js = re.search(r"<script>([\s\S]*?)</script>", decoded_hud)
    hud_js = m_js.group(1)

    # Extract pure state + replay functions by truncating right before DOM event bindings
    cut_idx = hud_js.index("function isInTavern()")
    end_idx = hud_js.index("function hydrateFromTavern()")
    state_start = hud_js.index("let STATE = {")
    state_end = hud_js.index("let ALL_STARS =")

    first_greeting = json.dumps(card["data"]["first_mes"], ensure_ascii=False)

    test_harness = f"""
    {hud_js[state_start:state_end]}
    {hud_js[cut_idx:end_idx]}

    // 1. 模拟从第一章开局 -> 第一章结束跳崖获救转第二章 -> 后续自由探索
    const floor0 = {first_greeting};
    const floor1_ch1_to_ch2 = `跳入激流后被维克多救起，第一章结束转入第二章。<StatusPlaceHolderImpl/><update>
    {{
      "世界格局": {{
        "当前章节ID": "ch02_mercenary_and_rune",
        "当前章节名": "第二章 · 佣兵团砦与始源之觉醒",
        "章节状态": "自由探索中",
        "六大势力关系": {{ "海兰德王国": -50, "乔斯顿都市同盟": 45 }}
      }},
      "利奥": {{ "所在地ID": "mercenary_fort", "所在地详细": "维克多佣兵团砦 · 营房" }},
      "同伴关系": {{
        "jowy": {{ "立场": "失散", "所在位置": "kyaro", "好感": 120 }},
        "viktor": {{ "立场": "同伴", "好感": 50 }}
      }},
      "小队编成": {{ "前排": ["riliu", null, null] }}
    }}
    </update>`;
    // 2. 模拟大模型偷懒用无引号键名招募新星并切单挑
    const floor2 = `在森林结识新伙伴后遭遇强敌！<StatusPlaceHolderImpl/><update>
    利奥: {{ 波奇: 3200 }}
    宿星石板: {{ 已招募ID: ['riliu', 'jowy', 'viktor', 'mukumuku'], 已招募数量: 4 }}
    战斗引擎: {{ 当前模式: '单挑' }}
    </update>`;

    const finalState = replayChatUpdates(STATE, [floor0, floor1_ch1_to_ch2, floor2]);
    if (finalState.世界格局.当前章节ID !== 'ch02_mercenary_and_rune') {{
      throw new Error('Chapter 1->2 transition failed!');
    }}
    if (finalState.世界格局.六大势力关系.海兰德王国 !== -50 || finalState.世界格局.六大势力关系.乔斯顿都市同盟 !== 45) {{
      throw new Error('Faction relations transition failed!');
    }}
    if (finalState.利奥.所在地ID !== 'mercenary_fort' || finalState.利奥.波奇 !== 3200) {{
      throw new Error('Location or Potch update lost!');
    }}
    if (finalState.同伴关系.jowy.立场 !== '失散' || finalState.同伴关系.jowy.好感 !== 100) {{
      throw new Error('Unified companion jowy transition/clamp failed: ' + JSON.stringify(finalState.同伴关系.jowy));
    }}
    if (finalState.同伴关系.viktor.立场 !== '同伴' || finalState.同伴关系.viktor.好感 !== 50) {{
      throw new Error('Companion viktor update failed!');
    }}
    if ('宿命双星' in finalState) {{
      throw new Error('Legacy 宿命双星 block should be removed!');
    }}
    if (finalState.宿星石板.已招募数量 !== 4 || !finalState.宿星石板.已招募ID.includes('mukumuku')) {{
      throw new Error('Recruited star update lost!');
    }}
    if (finalState.战斗引擎.当前模式 !== '单挑') {{
      throw new Error('Loose unquoted-key update failed!');
    }}
    console.log('[PASS] Chapter 1->2 transition & simplified unified MVU replay passed (0 legacy fields, 100% accurate)');
    """
    res = subprocess.run(["node", "-e", test_harness], capture_output=True, text=True)
    assert res.returncode == 0, f"Variable replay test failed: {res.stderr}"
    print(res.stdout.strip())


def main():
    card = test_png_and_json_roundtrip()
    test_card_structure_and_worldbook(card)
    test_embedded_regex_and_hud(card)
    test_zero_loss_variable_replay(card)
    test_engine_duel_logic()
    print("\n=== ALL PACKAGE TESTS PASSED 100% ===")


if __name__ == "__main__":
    main()
