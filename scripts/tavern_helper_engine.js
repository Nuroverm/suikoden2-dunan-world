/**
 * 《幻想水浒传 II：杜南大世界》酒馆助手 (Tavern-Helper) 确定性后台引擎
 * 包含：
 *  1. 动态章节世界书路由器 (PlotScheduler) —— 零提前剧透、按当前章节ID精准启闭
 *  2. 确定性业力骰池 (KarmaDice 10d100) 与 宿命单挑(Duel)胜负结算器
 *  3. Inline / Sidecar 双模热切同步接口
 */

const CHAPTER_ENTRY_MAP = {
  ch01_cliff_oath: '[章节路由] 第一章 · 断崖誓言与暗夜突袭',
  ch02_mercenary_and_rune: '[章节路由] 第二章 · 佣兵团砦与始源之觉醒',
  ch03_muse_crisis: '[章节路由] 第三章 · 缪斯暗涌与双星分岔口',
  ch04_north_window: '[章节路由] 第四章 · 北窗古城立旗与百八星集结',
  ch05_two_river_greenhill: '[章节路由] 第五章 · 双河三族与绿山学园潜伏',
  ch06_luca_raid: '[章节路由] 第六章 · 血月夜袭与狂皇子卢卡讨伐战',
  ch07_tinto_neclord: '[章节路由] 第七章 · 亭托魔影与格雷戈敏斯特求援',
  ch08_lrenouille_finale: '[章节路由] 第八章 · 拉鲁尼亚终战与天山峠重逢',
};

/** 1. 动态章节路由：仅点亮当前章节条目，关闭其余7章 */
function syncChapterWorldbook() {
  if (typeof getVariables !== 'function') return;
  const vars = getVariables({ type: 'chat' }) || {};
  const stat = vars.stat_data || vars;
  const activeChapterId = stat?.世界格局?.当前章节ID || 'ch01_cliff_oath';

  if (typeof setWorldbookEntryEnabled !== 'function') return;
  for (const [chId, comment] of Object.entries(CHAPTER_ENTRY_MAP)) {
    const shouldEnable = chId === activeChapterId;
    try {
      setWorldbookEntryEnabled(comment, shouldEnable);
    } catch (err) {
      console.warn('[DunanEngine] 切换章节条目失败:', comment, err);
    }
  }
}

/** 2. 确定性 10d100 业力骰池刷新 */
function refreshKarmaDicePool() {
  const pool = Array.from({ length: 10 }, () => 1 + Math.floor(Math.random() * 100));
  if (typeof insertOrAssignVariables === 'function') {
    insertOrAssignVariables({ '战斗引擎.业力骰池': pool }, { type: 'chat' });
  }
  return pool;
}

/**
 * 3. 宿命单挑（Duel）确定性克制结算器
 * 规则：攻击 克 舍身一击；舍身一击 克 防御；防御 克 攻击
 */
function resolveDuelRound(playerMove, enemyMove) {
  const beats = { 攻击: '舍身一击', 舍身一击: '防御', 防御: '攻击' };
  if (playerMove === enemyMove) {
    return {
      outcome: '平手互拼',
      playerDmg: playerMove === '防御' ? 0 : 18,
      enemyDmg: playerMove === '防御' ? 0 : 18,
    };
  }
  if (beats[playerMove] === enemyMove) {
    return {
      outcome: '玩家克制破招',
      playerDmg: 0,
      enemyDmg: playerMove === '舍身一击' ? 45 : 32,
    };
  }
  return {
    outcome: '对手克制压制',
    playerDmg: enemyMove === '舍身一击' ? 42 : 28,
    enemyDmg: 0,
  };
}

/** 启动监听：每次酒馆消息更新后自动同步章节路由 */
if (typeof eventOn === 'function' && typeof tavern_events !== 'undefined') {
  eventOn(tavern_events.MESSAGE_RECEIVED, () => {
    syncChapterWorldbook();
  });
}

if (typeof window !== 'undefined') {
  window.DunanEngine = {
    syncChapterWorldbook,
    refreshKarmaDicePool,
    resolveDuelRound,
  };
}
