// Compared against Gambits 3.0.8. Review an entry again when either automation changes.
const gambits = (note, setting) => ({ preferGambits: true, note, setting });
const classpack = note => ({ preferGambits: false, note });
const byPack = (standalone, embedded) => pack => pack === "monster" ? embedded : standalone;

const arcaneShot = classpack("Classpack 的箭矢可以用自己的行动和效果。Gambits 的同名物品是奥术射击的选项标记，具体行动由另一件「奥术射击」物品提供，单独覆盖会丢失现有行动。");
const reviews = {
  "indomitable": classpack("两边都能在豁免失败后重掷。Classpack 用 Midi 的可选加值和物品次数，Gambits 的提示从战斗豁免工作流触发，并提供可选房规。"),
  "improved-divine-smite": classpack("双方都通过近战武器伤害加值添加 1d8 光耀。"),
  "reckless-attack": (pack, uuid) => uuid.endsWith(".wfcPaOM6uEXZO9TD")
    ? classpack("这是战狂变体，物品有额外的治疗行动。Gambits 的标准鲁莽攻击没有这项变体内容。")
    : gambits("Classpack 需先手动点行动。Gambits 会在自己回合第一次符合条件的力量近战攻击前询问，并在相应回合清除攻防效果。"),
  "entropic-ward": classpack("双方都会询问是否消耗反应与次数、给本次攻击劣势，以及在落空后为对同一攻击者的下一击提供优势。Classpack 以落空工作流和攻击者 Actor UUID 为准。"),
  "divine-health": classpack("双方都通过角色的状态免疫字段添加疾病免疫。"),
  "thought-shield": classpack("双方都提供心灵抗性并在受伤时将心灵伤害反弹给攻击者。"),
  "stroke-of-luck": gambits("Classpack 给失手攻击加固定 +99。Gambits 在确认命中前处理失手和天然 1，也能把失败检定的有效 d20 改为 20，并消耗次数。"),
  "maneuvers-riposte": gambits("Classpack 消耗卓越骰并为后续近战伤害加骰，武器攻击仍需玩家发起。启用 Gambits 的反击设置后，敌方近战落空会触发反应提示、选择武器并发起反击。", "Enable Riposte"),
  "grasping-arrow": arcaneShot,
  "arcane-shot-options-banishing-arrow": arcaneShot,
  "beguiling-arrow": arcaneShot,
  "arcane-shot-options-enfeebling-arrow": arcaneShot,
  "shadow-arrow": arcaneShot,
  "gift-of-the-gem-dragon": gambits("Classpack 提供分开的伤害和豁免行动。Gambits 受伤时检查距离和反应，询问使用后发起豁免并结算伤害和推离。"),
  "mobile": gambits("双方都加步行速度。Gambits 还会记录本回合近战攻击过的目标，并在启用其借机攻击自动化时免除对应借机攻击。", "Enable Opportunity Attack"),
  "war-caster": gambits("双方都提供专注豁免优势。启用 Gambits 借机攻击自动化时，其专长标记还允许选择符合条件的法术。", "Enable Opportunity Attack"),
  "matalotok": classpack("双方都有寒冷免疫与范围寒冷伤害行动。Gambits 的命中宏只播放攻击和爆裂动画，未自动结算范围伤害。"),
  "entangle": byPack(
    classpack("合集法术在首次失败时施加束缚，区域为困难地形，并提供力量检定挣脱。"),
    gambits("内嵌物品只在初始豁免失败时施加束缚。Gambits 还在区域中提供力量检定挣脱。")
  ),
  "power-word-stun": byPack(
    gambits("合集法术有生命值条件和回合末豁免，但绑定在持续效果并有 10 回合上限。Gambits 在施加时检查 150 HP 门槛，保留结束豁免。"),
    gambits("怪物副本有额外的首次体质豁免，缺少 150 HP 门槛及回合末结束豁免。Gambits 处理两项并移除首次豁免。")
  ),
  "phantasmal-killer": byPack(
    classpack("合集版已有初次豁免、恐慌、每回合结束的豁免与失败时的升环心灵伤害。"),
    gambits("怪物副本把伤害放在施放时，效果只施加恐慌。Gambits 把伤害放到后续回合末，并重复豁免。")
  ),
  "freedom-of-movement": byPack(
    gambits("合集版直接免疫束缚与麻痹。Gambits 按魔法来源判断，屏蔽魔法减速并提供挣脱非魔法束缚的行动。"),
    gambits("怪物内嵌效果将束缚和麻痹写进伤害免疫字段。Gambits 按魔法来源处理这两种状态、减速和非魔法挣脱。")
  ),
  "heroes-feast": byPack(
    classpack("合集版提供毒素与状态免疫、感知豁免优势和 2d10 上限。Gambits 的宴席创建需要 DDB Importer 的外部宏。"),
    classpack("怪物副本缺感知豁免优势和生命上限。Gambits 有两项加值，但宴席创建依赖 DDB Importer 的外部宏，未核准自动替换。")
  ),
  "ashardalons-stride": gambits("Classpack 有加速和独立伤害行动。Gambits 会沿移动路径检测经过的目标，并按目标每回合结算一次火焰伤害。其该项自动化需要进行中的战斗。"),
  "black-tentacles": classpack("双方都有区域触发、伤害、束缚和挣脱。Classpack 已有区域重复豁免及困难地形，Gambits 的放置宏要求已进入战斗。"),
  "cloud-of-daggers": classpack("双方都有进场／回合开始的区域伤害和同回合去重。Classpack 已用原生 Region 联动，Gambits 的放置宏要求已进入战斗。"),
  "ice-knife": classpack("双方在命中和落空后都结算相邻爆裂和升环伤害。Classpack 按当前场景格尺定位临时区域，要求有创建区域权限；Gambits 改用近邻和 GM 执行。"),
  "dissonant-whispers": gambits("Classpack 处理耳聋豁免。Gambits 还在失败且可以反应时标记使用反应并移动目标；危险地形仍需人工裁定。"),
  "stinking-cloud": gambits("Classpack 有模板和独立豁免行动。Gambits 会在区域回合事件中自动发起豁免并提示失去当回合动作。"),
  "enemies-abound": gambits("Classpack 改为恐慌并在受伤后重掷。Gambits 按恐慌免疫判定资格，处理受伤豁免和 Token 阵营的保存及恢复；随机选择目标仍需人工裁定。"),
  "kinetic-jaunt": gambits("Classpack 只增加步行速度。Gambits 还提供借机攻击免疫标记，并在同格结束回合时结算力场伤害。"),
  "vicious-mockery": gambits("双方都在豁免失败后给下一次攻击劣势。Gambits 另检查目标是否耳聋。"),
  "fizbans-platinum-shield": classpack("双方都给抗性及敏捷豁免减伤并能转移力场。Classpack 使用半身掩护状态和已预设的转移行动，Gambits 直接调整 AC／敏捷豁免并创建转移物品。"),
  "light": gambits("Classpack 只加 Token 光照。Gambits 另处理不情愿目标的敏捷豁免、重施清理上一个目标和主动熄灭。"),
  "enervation": classpack("Classpack 已有后续伤害行动、施法者和目标联动、距离检查及自动扣血模式下的治疗。Gambits 用回合对话处理动作，并在位移或墙变化时检查连线，两者的消耗及治疗流程有差异。"),
  "mental-prison": gambits("Classpack 做初次伤害和束缚。Gambits 还判断魅惑免疫，施加致盲／耳聋，并在移动或攻击触发结束时结算 10d10。"),
  "confusion": gambits("Classpack 只在豁免失败后附加效果。Gambits 会在回合开始掷骰并处理行动结果，回合结束豁免成功时移除效果。"),
  "motivational-speech": gambits("Classpack 提供临时生命值、感知豁免优势及独立攻击优势效果。Gambits 追踪本法术的临时生命值，在受击时授予下次攻击优势，并在临时生命值耗尽时结束。"),
  "hellish-rebuke": gambits("Classpack 提供带距离和视线条件的反应行动。Gambits 额外处理受伤事件、反应状态、向对应玩家提问和对伤害来源执行反应法术。"),
  "power-word-pain": gambits("Classpack 有减骰、结束豁免和施法尝试豁免。Gambits 还设置 10 尺移动速度，在施加前判定 HP 与免疫，并拦截未通过豁免的施法。"),
  "command": classpack("Classpack 有五个预设命令及趴下效果。Gambits 支持任意单词并在目标回合提醒，具体命令的执行仍交由桌上处理。"),
  "scatter": classpack("双方都能移动多个目标。Classpack 的传送已有 Token 预览、未占用和支撑检查，并始终从原施法位置计算距离。"),
  "holy-aura": gambits("Classpack 有范围增益和独立致盲豁免行动。Gambits 在受增益目标被邪魔或不死生物近战命中时自动发起豁免并绑定致盲与专注。"),
  "hideous-laughter": gambits("Classpack 有失能、回合末豁免和受伤豁免。Gambits 另拦截智力过低的目标，并在施法失败时施加倒地。"),
  "jump": classpack("双方都用持续效果标记法术；Gambits 对应效果也没有自动计算 2014 版的三倍跳跃距离。"),
  "zephyr-strike": gambits("Classpack 将优势、额外伤害和速度放在同一持续效果。Gambits 在选中的一次攻击才授予优势和加速、命中才补额外伤害，并有借机攻击免疫标记。"),
  "foresight": gambits("双方都给相关掷骰优势和被攻击劣势。Gambits 另处理先攻优势，并在同一施法者重新施展时清理先前效果。"),
  "circle-of-power": classpack("两边都有对魔法豁免的优势及成功时免伤。Classpack 的光环随区域变化，并识别更多 Midi 魔法来源标记。"),
  "cause-fear": classpack("双方都会施加恐慌并在每回合结束重掷豁免。"),
  "ray-of-sickness": classpack("Classpack 明确以命中目标触发体质豁免并记录中毒持续到施法者下回合末。Gambits 有相同中毒效果及独立豁免活动，未发现更完整的命中联动。"),
  "intellect-fortress": gambits("双方都有心灵抗性及智力、感知、魅力豁免优势。Gambits 还检查升环目标数量、视线和多个目标之间的距离。"),
  "web": classpack("双方都处理区域内豁免及挣脱。Classpack 还有区域离开时按本次施法清理束缚，且不用先进入战斗才能放置。")
};

export function reviewGambitsImport(identifier, rules, pack, uuid) {
  if (rules !== "2014") return;
  const review = reviews[identifier];
  return typeof review === "function" ? review(pack, uuid) : review;
}
