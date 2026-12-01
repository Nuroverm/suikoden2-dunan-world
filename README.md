# 《幻想水浒传 II：杜南大世界 · 辉盾与黑刃的物语》

> 作者：Nuroverm  
> SillyTavern 大世界角色卡 + 108 宿星游戏化前端 HUD + `st-galgame-theater` 122 角色高清头像对话框

## 仓库内容
- `dist/幻想水浒传2_杜南大世界.png` — 可直接拖入 SillyTavern 导入的成品 PNG 角色卡（V2/V3 双块）
- `dist/幻想水浒传2_杜南大世界.json` — 成品 JSON 角色卡
- `dist/worldbook_full_63.json` — 63 条大世界世界书（8 大模块，约 3 万字）
- `assets/portraits_108/` — 122 位《幻想水浒传 II》2025 HD 重制版全员游戏头像（WebP 轻量化，供 `testingcf.jsdelivr.net` 秒开加载）
- `frontend/dunan_hud.html` — 杜南大世界游戏化 HUD（23 城交互地图、108 宿星石板、四拍核心循环、零丢失 `<update>` 重演引擎）
- `frontend/theater/` — 基于 `st-galgame-theater` 的小剧场 × 头像对话框插件与专属适配器
- `scripts/` — 一键抓图、适配器编译、打包与自动化回归测试脚本

## CDN 静态资源基址（推送至 GitHub 后自动生效）
`https://testingcf.jsdelivr.net/gh/Nuroverm/suikoden2-dunan-world@main/assets`
