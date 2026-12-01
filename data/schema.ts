import { z } from 'zod';

const clamp = (val: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(val) ? val : min));

const BoundedInt = (min: number, max: number, fallback: number) =>
  z.preprocess(
    (v) => {
      const n = typeof v === 'string' ? Number(v) : v;
      return typeof n === 'number' && Number.isFinite(n) ? clamp(Math.round(n), min, max) : fallback;
    },
    z.number().int().min(min).max(max)
  );

export const CompanionSchema = z.object({
  称呼: z.string().default('未知'),
  立场: z.enum(['同伴', '未相遇', '盟友', '中立', '宿敌', '失散']).catch('未相遇'),
  好感: BoundedInt(-100, 100, 0),
  所在位置: z.string().default('kyaro'),
  当前心境: z.string().default(''),
});

export const Suikoden2OpenWorldSchema = z.object({
  世界时间: z.object({
    太阳历年: BoundedInt(455, 470, 460),
    月份: BoundedInt(1, 12, 4),
    日期: BoundedInt(1, 31, 12),
    时段: z.enum(['晨', '昼', '暮', '夜']).catch('夜'),
    天气: z.string().default('晴朗'),
  }),

  世界格局: z.object({
    当前章节ID: z.enum([
      'ch01_cliff_oath',
      'ch02_mercenary_and_rune',
      'ch03_muse_crisis',
      'ch04_north_window',
      'ch05_two_river_greenhill',
      'ch06_luca_raid',
      'ch07_tinto_neclord',
      'ch08_lrenouille_finale',
    ]).catch('ch01_cliff_oath'),
    当前章节名: z.string().default('第一章 · 断崖誓言与暗夜突袭'),
    章节状态: z.enum(['自由探索中', '进行中', '已完结', '已改写']).catch('进行中'),
    当前时代局势: z.string().default('杜南大陆暗流涌动'),
    六大势力关系: z.object({
      海兰德王国: BoundedInt(-100, 100, -20),
      乔斯顿都市同盟: BoundedInt(-100, 100, 35),
      双河三族联邦: BoundedInt(-100, 100, 10),
      马蒂尔达骑士领: BoundedInt(-100, 100, 5),
      亭托矿山公国: BoundedInt(-100, 100, 10),
      托兰共和国: BoundedInt(-100, 100, 15),
    }),
    动态传闻板: z.array(z.string()).catch([]),
    历史蝴蝶效应: z.array(z.string()).catch([]),
  }),

  利奥: z.object({
    等级: BoundedInt(1, 99, 5),
    HP: BoundedInt(0, 9999, 120),
    最大HP: BoundedInt(1, 9999, 120),
    武器名: z.string().default('玄觉双拐'),
    武器等级: BoundedInt(1, 16, 1),
    持有纹章: z.array(z.string()).catch(['未觉醒']),
    波奇: BoundedInt(0, 9999999, 2000),
    所在地ID: z.string().default('kyaro'),
    所在地详细: z.string().default('东境山坡 · 篝火营地'),
  }),

  小队编成: z.object({
    前排: z.tuple([z.string().nullable(), z.string().nullable(), z.string().nullable()]).catch(['riliu', 'jowy', null]),
    后排: z.tuple([z.string().nullable(), z.string().nullable(), z.string().nullable()]).catch([null, null, null]),
  }),

  同伴关系: z.record(z.string(), CompanionSchema),

  本据地: z.object({
    已解锁: z.boolean().catch(false),
    城塞名: z.string().default('北窗古城'),
    城塞等级: BoundedInt(0, 4, 0),
    总兵力: BoundedInt(0, 100000, 0),
    士气: BoundedInt(0, 100, 75),
    已建设施: z.array(z.string()).catch([]),
  }),

  宿星石板: z.object({
    已招募数量: BoundedInt(1, 108, 2),
    已招募ID: z.array(z.string()).catch(['riliu', 'jowy']),
    已获传闻ID: z.array(z.string()).catch([]),
  }),

  战斗引擎: z.object({
    当前模式: z.enum(['自由探索', '小队战', '单挑', '军团战', '料理对决']).catch('自由探索'),
    单挑状态: z.object({
      对手名: z.string().default(''),
      对手HP: BoundedInt(0, 1000, 100),
      我方HP: BoundedInt(0, 1000, 100),
      回合数: BoundedInt(0, 99, 0),
      对手暗示台词: z.string().default(''),
    }),
    军团战状态: z.object({
      战役名: z.string().default(''),
      我方战力: BoundedInt(0, 1000, 100),
      敌方战力: BoundedInt(0, 1000, 100),
      战况阶段: z.string().default('未开战'),
    }),
  }),
});

export type Suikoden2OpenWorldState = z.infer<typeof Suikoden2OpenWorldSchema>;

export function sanitizeState(raw: unknown): Suikoden2OpenWorldState {
  return Suikoden2OpenWorldSchema.parse(raw);
}
