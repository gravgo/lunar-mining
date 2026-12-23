// 登陆月球 · 全局配置（v2.4.0；与 config/game.json 同步维护；file:// 下无法 fetch，故内联）
(function (root) {
  "use strict";
  root.LUNAR_CONFIG = {
  "version": "2.4.0",
  "meta": {
    "title": "登陆月球",
    "subtitle": "月面采矿养成 · v2.4 星际货运版",
    "mode": "单机养成小游戏 / 2D 轻量物理",
    "notice": "v2.4：任务限时随飞船等级递减（Lv.1 120s → Lv.9 30s，最后 10 秒大倒计时）；燃料舱 Lv.1 60L 并按比例成长，HUD 燃料条升级；引擎每级推力 +10%、油耗 +5%，起落架新增近月精控，其它部件联动调整；升级更难、维修费按损坏程度与飞船等级计算；AI 升级助手简化为一枚大开关按钮，开启即自动最优升级；取消选矿区，矿区随飞船等级自动匹配；新舰首航礼（飞船放大 + 细节 + 分享）与 Lv.5 自定义舰名；五星评价；原创分享玩法「月面补给站 · 星际货运线」：分享开补给舱、纪念章图鉴、补给站 1→5 级，不限次数；免修券自动抵扣维修费。 v2.4.6：Lv.1～9 着陆区统一为 Lv.1 宽度（190±14px）；难度以陨石为主——Lv.1→9 陨石逐级更密、更快、更大、同屏更多；自然下落重力随飞船等级递增（130→194 px/s²）。"
  },
  "world": {
    "width": 1080,
    "height": 1920,
    "groundBaseY": 1620,
    "hudTop": 150
  },
  "physics": {
    "gravity": 130,
    "thrust": 620,
    "strafeAccel": 220,
    "fuelMax": 60,
    "fuelPushPerSec": 5,
    "fuelStrafePerSec": 2,
    "strafeDamp": 0.6,
    "visualTilt": 0.09,
    "startX": 540,
    "startVxRange": 24,
    "timeLimit": 300,
    "footHalfWidth": 34,
    "shipHalfHeight": 44,
    "safeMaxVy": 90,
    "safeMaxVx": 60
  },
  "starRules": {
    "five": {
      "vy": 28,
      "vx": 18,
      "offsetRatio": 0.2,
      "minFuel": 15,
      "title": "月神级完美着陆"
    },
    "four": {
      "vy": 40,
      "vx": 26,
      "offsetRatio": 0.35,
      "minFuel": 12,
      "title": "大师级降落"
    },
    "three": {
      "vy": 55,
      "vx": 36,
      "offsetRatio": 0.52,
      "title": "漂亮着陆"
    },
    "two": {
      "vy": 72,
      "vx": 48,
      "offsetRatio": 0.7,
      "title": "稳了"
    },
    "one": {
      "title": "着陆成功"
    }
  },
  "startResources": {
    "ore": 30,
    "parts": 0
  },
  "partOrder": [
    "engine",
    "tank",
    "gear",
    "stabilizer",
    "rcs",
    "drill"
  ],
  "parts": {
    "engine": {
      "name": "引擎",
      "desc": "主推进推力 ×1.10/级，主推油耗 ×1.05/级（净效率约 +4.8%/级）"
    },
    "tank": {
      "name": "燃料舱",
      "desc": "燃料上限 Lv.1 60L，每级 ×1.25"
    },
    "gear": {
      "name": "起落架",
      "desc": "安全垂速 +4、安全横速 +3/级；新增近月精控 4%/级（离月面 260px 内推力输出更柔和、近月横向阻尼增加）"
    },
    "stabilizer": {
      "name": "稳定器",
      "desc": "自动稳姿：松开方向键后横向自动刹停，全高度阻尼 +0.08/s/级，近月再加 0.06/s/级"
    },
    "rcs": {
      "name": "侧推喷口",
      "desc": "左右平移加速度 ×1.08/级，侧推油耗 ×1.03/级"
    },
    "drill": {
      "name": "钻探机",
      "desc": "矿石 +10%/级；Lv.4/6/8 各 +1 零件，Lv.9 再 +2（满级共 +5 零件/局）"
    }
  },
  "partMaxLevel": 9,
  "upgrade": {
    "oreBase": 20,
    "orePow": 1.35,
    "partsFromLevel": 4,
    "partsMult": 1.2
  },
  "modifiers": {
    "engineThrustMultPerLevel": 1.1,
    "engineFuelMultPerLevel": 1.05,
    "tankFuelBase": 60,
    "tankFuelMultPerLevel": 1.25,
    "gearVyPerLevel": 4,
    "gearVxPerLevel": 3,
    "nearGroundHeight": 260,
    "nearGroundPrecisionPerLevel": 0.04,
    "nearGroundDampPerLevel": 0.06,
    "stabilizerDampPerLevel": 0.08,
    "rcsAccelMultPerLevel": 1.08,
    "rcsFuelMultPerLevel": 1.03,
    "drillOrePerLevel": 0.1,
    "drillPartsLevels": [
      4,
      6,
      8
    ],
    "drillPartsLevel9Bonus": 2
  },
  "economy": {
    "starMult": [
      1,
      1.2,
      1.45,
      1.75,
      2.2
    ],
    "firstClearOreMult": 0.5
  },
  "feedback": {
    "enabled": true,
    "slowmoMs": 200,
    "slowmoScale": 0.05,
    "slowmoRebound": 1.3,
    "resultDelay": {
      "success": 2,
      "fail": 2.2,
      "timeout": 2
    },
    "shake": {
      "three": 0.32,
      "two": 0.22,
      "one": 0.16,
      "crash": 1.35,
      "timeout": 0.15
    },
    "flash": {
      "three": 0.26,
      "two": 0.2,
      "one": 0.14,
      "crash": 1,
      "timeout": 0.15
    },
    "confetti": {
      "three": 26,
      "two": 14,
      "one": 8
    },
    "text": {
      "y": 560,
      "maxWidth": 940,
      "fontBase": 112,
      "life": 2
    },
    "bigBadgeOre": 10,
    "copy": {
      "three": [
        "稳得像焊在地上！",
        "教科书级落地！",
        "月面钉子户！",
        "这手感，绝了！",
        "满分，收工！",
        "月球：给你颁个奖！",
        "丝滑得像开了挂！",
        "三星！帅到发光！",
        "满分落地，掌声呢？",
        "轻轻一放，完美！",
        "这波操作能吹一年！",
        "月亮都被你稳住了！",
        "三星到手，帅炸了！",
        "落地自带BGM！",
        "稳！月球给你鼓掌！",
        "满分答卷，交卷！",
        "这技术，建议出书！",
        "轻盈落地，绝了！",
        "零失误！教科书！",
        "三星！这就是手感！",
        "月面：欢迎常来！",
        "稳到离谱！满分！",
        "这一落，值回票价！",
        "完美落地，无可挑剔！",
        "月球：甘拜下风！",
        "一把过，漂亮！",
        "这波稳得像AI！",
        "三星！请收下膝盖！",
        "满分着陆，封神！",
        "落得漂亮，走得潇洒！",
        "稳！全场最佳！",
        "满分，不用解释！",
        "这落地，赏心悦目！",
        "月球认证：完美！",
        "手感在线，三星！",
        "漂亮！再来一把！"
      ],
      "two": [
        "漂亮！就差一点点！",
        "丝滑落地，小稳！",
        "再准一点就满星！",
        "稳中带秀！",
        "不错不错，有内味了！",
        "差一点点就封神！",
        "落地成功，帅！",
        "稳了，但还能更稳！",
        "漂亮！月亮点点头！",
        "这波不亏，下把满星！",
        "两星到手，稳！",
        "落得不错，再秀点！",
        "就差一脚油门的事！",
        "稳稳当当，差口气！",
        "漂亮！离封神一步！",
        "两星也很香！",
        "手感可以，继续！",
        "差一点就完美！",
        "不错！下次拿三星！",
        "两星，稳稳的幸福！",
        "落地漂亮，有点东西！",
        "这落点，再准点就绝了！",
        "两星！距离封神一步！",
        "稳！就差临门一脚！",
        "两星，值得庆祝！",
        "差一点点，下次补上！",
        "有两把刷子！",
        "落得好看，就差一丢丢！",
        "漂亮落地，小有成就！",
        "满分在路上，别急！"
      ],
      "one": [
        "成了！回家交差！",
        "平安落地，稳！",
        "歪一点也是落地！",
        "落地就是胜利！",
        "能站住，就是本事！",
        "摇摇晃晃，也算到站！",
        "活着下船，满分心态！",
        "好歹是下来了！",
        "及格！下次更漂亮！",
        "落地成功，喘口气！",
        "一到手，先保命！",
        "站着下来就是赢！",
        "险胜！心跳加速了！",
        "成功上岸，不易！",
        "落地了，先歇会儿！",
        "安全着陆，虽然歪！",
        "稳住，没摔就算赢！",
        "成功落地，鼓掌！",
        "有惊无险，过关！",
        "磕磕绊绊，也算赢！",
        "能落地就是好飞船！",
        "歪打正着，也是本事！",
        "心跳落地，稳了！",
        "过关！下次稳点！",
        "落个地，真不容易！",
        "成功！姿势不重要！",
        "一星也是星！",
        "先落地，后完美！",
        "稳稳当当，勉强过关！",
        "下来了，就是胜利！"
      ],
      "firstClear": [
        "新矿区解锁，继续挖！",
        "首通！这片月面归你了！",
        "新坑已开，矿石管够！",
        "开门红！旗子插上了！",
        "月球：又一处归你了！",
        "首战告捷，奖励到账！",
        "首通！新区域已解锁！",
        "旗开得胜，继续冲！",
        "新矿区到手，挖起来！",
        "第一次来，直接拿下！",
        "首通奖励，拿得漂亮！",
        "旷野星辰，任你去挖！",
        "新地图已点亮！",
        "旗子一插，地盘归你！",
        "首通！这波血赚！",
        "新矿区：欢迎来挖！",
        "一血拿下，奖励丰厚！",
        "首通到手，继续深入！",
        "又开一片新天地！",
        "解锁进度加一！"
      ],
      "failSelf": [
        "月球表面喜提新坑！",
        "飞船：我先下线了。",
        "摔得很有创意！",
        "月亮：这锅我不背！",
        "啪！和月面贴贴了。",
        "飞船已就地解散。",
        "真·登陆（脸着地）。",
        "修船厂的VIP来了！",
        "炸得很响，姿势很野！",
        "月球：又来给我挠痒痒？",
        "飞船：这单我拒签！",
        "落地姿势：自由落体！",
        "月球表面，一键装修！",
        "飞船当场摆烂了。",
        "这不是摔，是砸！",
        "月球坑：新增业主一个！",
        "飞船表示：真不是我！",
        "碎了一地，挺别致！",
        "这次着陆叫「砰」。",
        "月球：装修队来了！",
        "飞船已炸成烟花。",
        "摔出了艺术感！",
        "全险…也没全保住。",
        "免费帮月球松土！",
        "这波叫天女散花！",
        "飞船：我先碎为敬！",
        "咣当！飞船当场下线。",
        "摔得响，起码热闹！",
        "修船师傅：来来来！",
        "飞船：体验零分。"
      ],
      "failComfort": [
        "没事，坑多不差这一个。",
        "差一点点，下次稳给你看！",
        "飞船没事，再来一次！",
        "慢慢来，月亮又不会跑。",
        "歇口气，船坞里见！",
        "失败是月球送的彩蛋。",
        "先回船坞充充电，再来！",
        "这次记下经验，下次满分！",
        "别急，稳一点就成！",
        "摔一跤，离成功近一步！",
        "没关系，飞船能修好！",
        "手感是练出来的，加油！",
        "已经飞得很稳了，再来！",
        "月亮等你回来！",
        "下次轻一点就完美！",
        "慢慢找感觉，不着急。",
        "失败不算什么，继续飞！",
        "你离成功只差一点点！",
        "深呼吸，再来一次！",
        "飞船等你带它翻盘！",
        "失败是成功的前奏。",
        "下一次，一定更漂亮！",
        "别灰心，月亮陪着你。",
        "调整一下，满血归来！",
        "这一摔，是加分项！",
        "节奏稳住，下把拿下！",
        "慢慢练，手感会回来的！",
        "别气馁，所有人都在摔！",
        "差一步，再来一定行！",
        "放宽心，月球不记仇！"
      ],
      "failTimeout": [
        "在月球飘了五分钟，敬业！",
        "燃料耗尽：我先睡会儿。",
        "超时了，但风景看饱了！",
        "下次快准狠，别恋战！",
        "月亮观光团，今日到期！",
        "飘了五分钟，也够本了！",
        "超时打卡，下次早点落！",
        "飞船：玩得太开心忘了落。",
        "超时！月亮请你常驻？",
        "下次别客气，直接落！"
      ],
      "failExtra": {
        "normal": "维修费 -{n}，钱包在滴血…",
        "zero": "维修费 0，穷得刚刚好。",
        "bigBadge": "肉疼加倍 · 下次轻点砸"
      },
      "failMeteor": [
        "陨石：顺路签收！",
        "天上掉下个锤子！",
        "陨石精准投递！",
        "这波是免费改装！",
        "月球快递，签收失败。",
        "躲得过初一，躲不过陨石",
        "飞船：我被星星追尾了",
        "不怪你，怪月球抛石机。",
        "抬头！流星要付费了！",
        "下次盯紧预警箭头呀",
        "陨石没长眼，别硬碰",
        "月亮：铁饼来喽！"
      ],
      "five": [
        "五星！月神亲自给你颁奖！",
        "月神级落地，这波直接封神！",
        "五星满分！月球都看呆了！",
        "垂稳、位准、油够，教科书都没有你这么稳！",
        "月神认证！这手感建议申请专利！",
        "完美到月球想给你立碑！",
        "五星落地，帅到宇宙静音！",
        "月球：这是人能落出来的？",
        "稳、准、省，五星全中，没得挑！",
        "月神号都鼓掌：落地就服你！",
        "这波五星，能吹到下一个登月周期！",
        "差一点就满分？不，你就是满分！",
        "五星飘落，月球表面最靓的仔！",
        "油都没用多少，月神直呼内行！",
        "这精度，GPS 来了都得喊声师傅！",
        "五星完美收工，月球给你让 C 位！"
      ],
      "four": [
        "四星！就差一丢丢月神级！",
        "大师级降落，稳得很有排面！",
        "四星到手，月球已经记住你了！",
        "落得又稳又准，月神在后台偷看！",
        "四星！再抠一丢丢就是传奇！",
        "稳稳的大师级，这波不亏！",
        "差一颗星，但帅已经拉满了！",
        "四星落地，月球给你敬个礼！",
        "这手感，月面 VIP 认证！",
        "四星！下把冲个五星封神！",
        "落点相当漂亮，月神给你点赞！",
        "大师级操作，还有一颗星等你摘！",
        "四星稳场，嫦娥都想找你学落地！",
        "这波落地有一手，距离封神一步！",
        "四星收工，月面掌声不断！",
        "稳中带秀，五星就在下一把！"
      ]
    },
    "failFx": {
      "enabled": true,
      "slowmoMs": 320,
      "freezeMs": 60,
      "slowmoScale": 0.04,
      "rebound": 1.25,
      "shake": 1.8,
      "aftershock": 0.5,
      "aftershockDelay": 0.3,
      "rotShake": 0.6,
      "flash": 1,
      "vignette": 0.45,
      "fireball": true,
      "rings": 5,
      "sparks": 110,
      "drips": 30,
      "debris": 46,
      "bigDebris": 6,
      "smoke": 28,
      "puffs": 10,
      "cracks": 7,
      "meteorChunks": 8,
      "wreckFallMs": 600,
      "mobileScale": 0.85,
      "timeout": {
        "shake": 0.22,
        "flash": 0.3,
        "vignette": 0.4,
        "puffs": 12,
        "blink": 2
      }
    },
    "juice": {
      "enabled": true,
      "nearMiss": {
        "comboWindowSec": 6,
        "comboTag": "连击",
        "baseFreq": 520,
        "freqStep": 90
      },
      "onTarget": {
        "cooldownSec": 1.2,
        "hTol": 26,
        "vyMax": 150
      }
    }
  },
  "zones": {
    "calm": {
      "name": "静海平原",
      "tier": 1,
      "safeWidth": 190,
      "widthJitter": 14,
      "pits": 1,
      "peaks": 1,
      "ores": 1,
      "startY": 480,
      "startVxRange": 16,
      "baseOre": 20,
      "baseParts": 0,
      "repairCost": 3,
      "unlockScore": 0,
      "desc": "平坦开阔，适合新飞船试落"
    },
    "hills": {
      "name": "澄海丘陵",
      "tier": 2,
      "safeWidth": 190,
      "widthJitter": 14,
      "pits": 2,
      "peaks": 1,
      "ores": 2,
      "startY": 470,
      "startVxRange": 24,
      "baseOre": 40,
      "baseParts": 0,
      "repairCost": 6,
      "unlockScore": 12,
      "desc": "丘陵与陨石坑交错，陨石开始变密"
    },
    "storm": {
      "name": "风暴洋裂谷",
      "tier": 3,
      "safeWidth": 190,
      "widthJitter": 14,
      "pits": 3,
      "peaks": 2,
      "ores": 2,
      "startY": 460,
      "startVxRange": 30,
      "baseOre": 70,
      "baseParts": 1,
      "repairCost": 10,
      "unlockScore": 21,
      "desc": "裂谷深处埋着月核零件，陨石越来越密"
    },
    "rain": {
      "name": "雨海矿脉",
      "tier": 4,
      "safeWidth": 190,
      "widthJitter": 14,
      "pits": 3,
      "peaks": 2,
      "ores": 3,
      "startY": 450,
      "startVxRange": 36,
      "baseOre": 110,
      "baseParts": 2,
      "repairCost": 16,
      "unlockScore": 33,
      "desc": "矿脉密集，陨石连绵不断"
    },
    "south": {
      "name": "南极-艾特肯",
      "tier": 5,
      "safeWidth": 190,
      "widthJitter": 14,
      "pits": 3,
      "peaks": 3,
      "ores": 3,
      "startY": 440,
      "startVxRange": 42,
      "baseOre": 170,
      "baseParts": 4,
      "repairCost": 24,
      "unlockScore": 45,
      "desc": "最终试炼：陨石最密、下落最快"
    }
  },
  "zoneOrder": [
    "calm",
    "hills",
    "storm",
    "rain",
    "south"
  ],
  "startZone": "calm",
  "saveKey": "lunar_mining_v2_save",
  "logicHz": 60,
  "shipLevels": {
    "thresholds": [
      6,
      12,
      18,
      24,
      30,
      36,
      42,
      48,
      54
    ],
    "names": [
      "雏鹰号",
      "鎏金号",
      "双舷号",
      "猎隼号",
      "铁壁号",
      "流光号",
      "旭日号",
      "天眼号",
      "月神号"
    ],
    "nameUnlockTier": 5,
    "nameMax": 8,
    "namePresets": [
      "广寒号",
      "月神之锤",
      "嫦娥快递",
      "玉兔快跑",
      "挖矿一号",
      "环形山之主",
      "阿波罗的铲子",
      "静海号",
      "月桂号",
      "星尘号",
      "银色闪电",
      "月背行者",
      "长夜号",
      "天问号",
      "望舒号",
      "揽月号",
      "月面钉子户",
      "小胖号",
      "探险家号",
      "北斗号"
    ]
  },
  "meteors": {
    "enabled": true,
    "warnTime": 0.8,
    "hitRadius": 26,
    "hitScale": 0.8,
    "nearMiss": 26,
    "dodgeScore": 20,
    "fairnessGap": 110,
    "byShipLevel": true,
    "byTier": [
      {
        "intervalMin": 8.5,
        "intervalMax": 11,
        "vyMin": 150,
        "vyMax": 210,
        "vxRatio": 0.25,
        "radiusMin": 24,
        "radiusMax": 34,
        "maxAlive": 1,
        "doubleChance": 0,
        "firstDelay": 2.4
      },
      {
        "intervalMin": 6.4,
        "intervalMax": 8.8,
        "vyMin": 162,
        "vyMax": 224,
        "vxRatio": 0.28,
        "radiusMin": 24,
        "radiusMax": 35,
        "maxAlive": 2,
        "doubleChance": 0.04,
        "firstDelay": 2.2
      },
      {
        "intervalMin": 4.6,
        "intervalMax": 6.2,
        "vyMin": 180,
        "vyMax": 246,
        "vxRatio": 0.31,
        "radiusMin": 26,
        "radiusMax": 38,
        "maxAlive": 2,
        "doubleChance": 0.08,
        "firstDelay": 2
      },
      {
        "intervalMin": 3.6,
        "intervalMax": 4.9,
        "vyMin": 198,
        "vyMax": 268,
        "vxRatio": 0.34,
        "radiusMin": 27,
        "radiusMax": 40,
        "maxAlive": 2,
        "doubleChance": 0.12,
        "firstDelay": 1.8
      },
      {
        "intervalMin": 2.9,
        "intervalMax": 4,
        "vyMin": 218,
        "vyMax": 292,
        "vxRatio": 0.37,
        "radiusMin": 28,
        "radiusMax": 42,
        "maxAlive": 3,
        "doubleChance": 0.16,
        "firstDelay": 1.6
      },
      {
        "intervalMin": 2.3,
        "intervalMax": 3.3,
        "vyMin": 240,
        "vyMax": 316,
        "vxRatio": 0.4,
        "radiusMin": 29,
        "radiusMax": 44,
        "maxAlive": 3,
        "doubleChance": 0.2,
        "firstDelay": 1.5
      },
      {
        "intervalMin": 1.75,
        "intervalMax": 2.5,
        "vyMin": 262,
        "vyMax": 340,
        "vxRatio": 0.44,
        "radiusMin": 30,
        "radiusMax": 46,
        "maxAlive": 3,
        "doubleChance": 0.28,
        "firstDelay": 1.4
      },
      {
        "intervalMin": 1.55,
        "intervalMax": 2.2,
        "vyMin": 284,
        "vyMax": 366,
        "vxRatio": 0.48,
        "radiusMin": 31,
        "radiusMax": 48,
        "maxAlive": 4,
        "doubleChance": 0.32,
        "firstDelay": 1.3
      },
      {
        "intervalMin": 1.1,
        "intervalMax": 1.7,
        "vyMin": 306,
        "vyMax": 392,
        "vxRatio": 0.55,
        "radiusMin": 32,
        "radiusMax": 50,
        "maxAlive": 4,
        "doubleChance": 0.4,
        "firstDelay": 1.2
      }
    ],
    "zones": {
      "calm": {
        "intervalMin": 8.5,
        "intervalMax": 11,
        "vyMin": 150,
        "vyMax": 210,
        "vxRatio": 0.25,
        "radiusMin": 24,
        "radiusMax": 34,
        "maxAlive": 1,
        "doubleChance": 0,
        "firstDelay": 2.4
      },
      "hills": {
        "intervalMin": 4.6,
        "intervalMax": 6.2,
        "vyMin": 180,
        "vyMax": 246,
        "vxRatio": 0.31,
        "radiusMin": 26,
        "radiusMax": 38,
        "maxAlive": 2,
        "doubleChance": 0.08,
        "firstDelay": 2
      },
      "storm": {
        "intervalMin": 2.9,
        "intervalMax": 4,
        "vyMin": 218,
        "vyMax": 292,
        "vxRatio": 0.37,
        "radiusMin": 28,
        "radiusMax": 42,
        "maxAlive": 3,
        "doubleChance": 0.16,
        "firstDelay": 1.6
      },
      "rain": {
        "intervalMin": 1.75,
        "intervalMax": 2.5,
        "vyMin": 262,
        "vyMax": 340,
        "vxRatio": 0.44,
        "radiusMin": 30,
        "radiusMax": 46,
        "maxAlive": 3,
        "doubleChance": 0.28,
        "firstDelay": 1.4
      },
      "south": {
        "intervalMin": 1.1,
        "intervalMax": 1.7,
        "vyMin": 306,
        "vyMax": 392,
        "vxRatio": 0.55,
        "radiusMin": 32,
        "radiusMax": 50,
        "maxAlive": 4,
        "doubleChance": 0.4,
        "firstDelay": 1.2
      }
    }
  },
  "rank": {
    "saveKey": "lunar_mining_rank_v1",
    "topN": 10,
    "keepRecords": 50,
    "defaultName": "月面机长",
    "nameMax": 8,
    "score": {
      "baseOreMult": 10,
      "starMult": [
        1,
        1.2,
        1.45,
        1.75,
        2.2
      ],
      "precisionMax": 60,
      "fuelMult": 3,
      "dodgeScore": 20,
      "speedBase": 60,
      "speedMult": 2
    }
  },
  "aiUpgrade": {
    "enabled": true,
    "maxBatch": 5,
    "costPartWeight": 25,
    "prefKey": "lunar_mining_ai_pref_v1",
    "weights": {
      "engine": 1,
      "tank": 0.85,
      "gear": 0.9,
      "stabilizer": 0.8,
      "rcs": 0.85,
      "drill": 0.75
    },
    "adjust": {
      "heavyGravity": 135,
      "narrowSafe": 110,
      "meteorTier": 3,
      "unlockGapScore": 2,
      "lowOreRatio": 0.5
    },
    "autoKey": "lunar_mining_ai_auto_v1"
  },
  "timeLimitsByTier": [
    120,
    101,
    85,
    71,
    60,
    50,
    42,
    36,
    30
  ],
  "zoneByTier": [
    "calm",
    "calm",
    "hills",
    "hills",
    "storm",
    "storm",
    "rain",
    "rain",
    "south"
  ],
  "gravityByTier": [
    130,
    138,
    146,
    154,
    162,
    170,
    178,
    186,
    194
  ],
  "repair": {
    "tierMultPerLevel": 0.08,
    "light": 0.6,
    "mid": 1,
    "heavy": 1.6,
    "timeout": 0.3,
    "lightMaxR": 1.2,
    "heavyMinR": 1.8
  },
  "graybox": {
    "enabled": true,
    "throttle": {
      "enabled": true,
      "holdMs": 180,
      "pulseThrustRatio": 0.5
    },
    "platforms": {
      "enabled": true,
      "richWidthRatio": 0.78,
      "bufferWidthRatio": 1.15,
      "richOreMult": 1.4,
      "bufferOreMult": 0.8
    },
    "highlights": {
      "enabled": true,
      "onTargetRatio": 0.25,
      "onTargetMs": 400,
      "pushTimeRatio": 0.35,
      "fastTimeMult": 0.8,
      "nearMissOrePer": 0
    }
  },
  "story": {
    "enabled": true,
    "chapters": [
      {
        "id": "ch1",
        "zone": "calm",
        "order": 1,
        "name": "试飞日",
        "client": "公司账本",
        "brief": "先把这艘旧船在开阔平原上落稳。",
        "risk": "陨石稀少，注意垂直速度",
        "tags": [
          "开阔平原",
          "微风",
          "昼面光照"
        ],
        "missions": [
          {
            "id": "normal",
            "type": "stars",
            "name": "常规降落",
            "desc": "稳稳压到 3★",
            "stars": 3
          },
          {
            "id": "reserve",
            "type": "fuelLeft",
            "name": "残油保底",
            "desc": "落地余油留足",
            "stars": 3,
            "fuelMin": 12
          }
        ],
        "goal": {
          "type": "stars",
          "stars": 3,
          "count": 1
        },
        "unlock": {
          "type": "stars",
          "stars": 3,
          "runs": 1
        },
        "quips": {
          "perfect": [
            "站里的灯，又亮了一盏。",
            "首落平稳，旧船没掉链子。",
            "这一稳，比老机师还像样。"
          ],
          "steady": [
            "稳稳放下，老机师的样子。",
            "落是落下了，节奏还行。",
            "台面压住了，下次再轻一点。"
          ],
          "shaky": [
            "落是落下了，下次再轻一点。",
            "这次偏了些，对准台面再来。",
            "擦着边下来的，别慌着触地。"
          ]
        }
      },
      {
        "id": "ch2",
        "zone": "hills",
        "order": 2,
        "name": "第一桶矿",
        "client": "老矿主",
        "brief": "丘陵坑洼里挑落点，换第一批设备。",
        "risk": "台面宽窄不一，看好偏差",
        "tags": [
          "富矿脉",
          "坑洼连片",
          "碎石坡"
        ],
        "missions": [
          {
            "id": "rich",
            "type": "richPlatform",
            "name": "富矿采集",
            "desc": "落到高产台，矿石翻倍",
            "stars": 3
          },
          {
            "id": "reserve",
            "type": "fuelLeft",
            "name": "残油保底",
            "desc": "落地余油留足",
            "stars": 3,
            "fuelMin": 12
          },
          {
            "id": "normal",
            "type": "stars",
            "name": "常规降落",
            "desc": "稳稳压到 3★",
            "stars": 3
          }
        ],
        "goal": {
          "type": "richPlatform",
          "stars": 3,
          "count": 1
        },
        "unlock": {
          "type": "stars",
          "stars": 3
        },
        "quips": {
          "perfect": [
            "这一矿，够换台新设备了。",
            "富矿落得准，矿主点头了。",
            "厚矿脉端端正正端回来了。"
          ],
          "steady": [
            "富矿落得稳，下次还找你。",
            "样本保住了，台面没偏太多。",
            "这趟矿够本，下次挑准窄台。"
          ],
          "shaky": [
            "样本差点撒在坑边。",
            "窄台没吃住，矿石散了些。",
            "坑洼里蹭了一下，下次看准落点。"
          ]
        }
      },
      {
        "id": "ch3",
        "zone": "storm",
        "order": 3,
        "name": "裂谷里的零件",
        "client": "勘探队",
        "brief": "月核零件在裂谷深处，穿过去要无伤。",
        "risk": "碎屑带密集，注意躲避",
        "tags": [
          "碎屑带",
          "裂谷阴影",
          "气流紊乱"
        ],
        "missions": [
          {
            "id": "flawless",
            "type": "flawless",
            "name": "穿带无伤",
            "desc": "全程无伤穿过碎屑带",
            "stars": 3
          },
          {
            "id": "normal",
            "type": "stars",
            "name": "常规降落",
            "desc": "稳稳压到 3★",
            "stars": 3
          }
        ],
        "goal": {
          "type": "flawless",
          "stars": 3,
          "count": 1
        },
        "unlock": {
          "type": "stars",
          "stars": 4
        },
        "quips": {
          "perfect": [
            "毫发无损，零件到手。",
            "碎屑带穿得干净，船身齐整。",
            "一路无伤，勘探队记下你了。"
          ],
          "steady": [
            "穿过来了，船身还算齐整。",
            "擦着碎屑边过来的，没大伤。",
            "零件拿到了，下次躲利索些。"
          ],
          "shaky": [
            "擦着碎屑带过来的，下次看路。",
            "船身蹭了几道，伤得不轻。",
            "碎屑没躲开，提前看预警绕开。"
          ]
        }
      },
      {
        "id": "ch4",
        "zone": "rain",
        "order": 4,
        "name": "货运航线",
        "client": "货运站",
        "brief": "固定货运单，残油与偏差都要交代。",
        "risk": "矿脉密集，油料紧张",
        "tags": [
          "矿脉密集",
          "侧风",
          "低油航线"
        ],
        "missions": [
          {
            "id": "fast",
            "type": "fast",
            "name": "准时货运",
            "desc": "赶在时限八成内落地",
            "stars": 3
          },
          {
            "id": "reserve",
            "type": "fuelLeft",
            "name": "残油保底",
            "desc": "落地余油留足",
            "stars": 3,
            "fuelMin": 12
          },
          {
            "id": "normal",
            "type": "stars",
            "name": "常规降落",
            "desc": "稳稳压到 3★",
            "stars": 3
          }
        ],
        "goal": {
          "type": "fuelSaver",
          "stars": 3,
          "count": 1
        },
        "unlock": {
          "type": "stars",
          "stars": 4
        },
        "quips": {
          "perfect": [
            "这趟油钱省下来了。",
            "货送到，余油还很宽裕。",
            "低油航线跑得漂亮，没烧半空。"
          ],
          "steady": [
            "货送到，余油还够回程。",
            "油料刚够，下次早一点减速。",
            "单子交了，余油卡着线。"
          ],
          "shaky": [
            "油料用得有点紧，下次早减速。",
            "半空烧了不少油，余量吃紧。",
            "满推太久，回程油差点没接上。"
          ]
        }
      },
      {
        "id": "ch5",
        "zone": "south",
        "order": 5,
        "name": "最后一次试飞",
        "client": "公司董事会",
        "brief": "南极试炼，证明船队能独立跑这条线。",
        "risk": "陨石最密、下落最快",
        "tags": [
          "南极极夜",
          "高速下落",
          "密集陨石"
        ],
        "missions": [
          {
            "id": "final",
            "type": "final",
            "name": "终局试炼",
            "desc": "3★ 落地并留下一项高光",
            "stars": 3
          },
          {
            "id": "normal",
            "type": "stars",
            "name": "常规降落",
            "desc": "稳稳压到 3★",
            "stars": 3
          }
        ],
        "goal": {
          "type": "stars",
          "stars": 3,
          "count": 1
        },
        "unlock": {
          "type": "stars",
          "stars": 4,
          "final": true
        },
        "quips": {
          "perfect": [
            "南极落稳了，航线打通。",
            "试炼通过，船队能独立跑线。",
            "极夜里落得干净，最后一关漂亮。"
          ],
          "steady": [
            "试炼通过，船队可以独立跑线。",
            "勉强过关，这趟不轻松。",
            "南极扛下来了，细节再收一收。"
          ],
          "shaky": [
            "勉强过关，这趟不轻松。",
            "高落下压得急，下次再早反推。",
            "陨石堆里钻过来的，路线再压短些。"
          ]
        }
      }
    ],
    "highlightTags": {
      "flawless": [
        "毫发无伤",
        "全程无伤"
      ],
      "fuelSaver": [
        "余油宽裕",
        "油钱省了"
      ],
      "fast": [
        "赶在时限前",
        "准时到港"
      ],
      "onTarget": [
        "准星贴得稳",
        "对得很正"
      ],
      "richPlatform": [
        "这台矿脉厚",
        "挑中富矿台"
      ],
      "nearMiss": [
        "擦着边过来的",
        "贴脸躲过"
      ]
    },
    "failQuips": {
      "vy": [
        "垂直还是太急，再早一点推。",
        "下压太猛，近月再收油。"
      ],
      "vx": [
        "横移没收住，落地前先刹稳。",
        "横漂压住了再放脚垫。"
      ],
      "off": [
        "落点偏了，对准台面再放下。",
        "台面没吃住，中心对正些。"
      ],
      "crash": [
        "撞上地形了，绕开坑和山头。",
        "蹭到坑沿，挑平缓台面落。"
      ],
      "meteor": [
        "被陨石扫到，提前看预警让开。",
        "陨石没躲开，留出让航空间。"
      ],
      "timeout": [
        "时间不够，路线再压短一些。",
        "绕圈太久，直着压短航线。"
      ],
      "fuel": [
        "余油见底，别把油烧在半空。",
        "半空满推太耗油，留点回程油。"
      ]
    },
    "failHints": {
      "vy": "早一点推主反推，近月再收油",
      "vx": "落地前先侧推刹稳横速",
      "off": "对准台面中心再放下，别急触地",
      "crash": "绕开坑和山头，挑平缓台面",
      "meteor": "看预警让开陨石，别贴航线走",
      "timeout": "路线压短，别在半空绕圈",
      "fuel": "少推满档，余油留够回程"
    },
    "missionBonus": {
      "enabled": true,
      "ore": 2,
      "maxPerRun": 2,
      "label": "委托完成"
    }
  },
  "career": {
    "enabled": true,
    "lines": {
      "steady": {
        "name": "老机长",
        "alias": "稳准",
        "parts": [
          "gear",
          "stabilizer"
        ],
        "desc": "求稳的安全手册派",
        "ending": "你把每一次落地都写成了安全手册，船队在你的手里稳如磐石。"
      },
      "rich": {
        "name": "拓矿者",
        "alias": "高产",
        "parts": [
          "drill",
          "tank"
        ],
        "desc": "险中求富的矿主派",
        "ending": "你敢挑最厚的矿脉，船肚里的矿石替船队撑起了整条航线。"
      },
      "agile": {
        "name": "尖兵",
        "alias": "机动",
        "parts": [
          "engine",
          "rcs"
        ],
        "desc": "穿带最快的灵活派",
        "ending": "碎屑带追不上你的尾焰，船队最灵的那艘，是你飞出来的。"
      }
    },
    "partWeight": 1,
    "label": {
      "minLead": 2,
      "minSum": 4,
      "hybridName": "混合新手",
      "labelChapter": 4
    },
    "bonus": {
      "richPlatform": {
        "rich": 2
      },
      "flawless": {
        "agile": 2
      },
      "fuelSaver": {
        "steady": 2
      },
      "fast": {
        "agile": 2
      },
      "fuelLeft": {
        "steady": 2
      }
    },
    "reset": {
      "oreCost": 30,
      "label": "洗点"
    },
    "endingHybrid": "航线打通了，你还没定下自己的行当——再飞几局，找找手感。"
  },
  "supply": {
    "enabled": true,
    "oreMin": 1,
    "oreMax": 4,
    "orePerLevel": 0,
    "couponChance": 0.12,
    "couponPerLevel": 0.01,
    "partChance": 0.06,
    "partPerLevel": 0.01,
    "badgeChance": 0.15,
    "badgePerLevel": 0.01,
    "badgeDupOre": 2,
    "levels": [
      {
        "level": 1,
        "name": "临时补给点",
        "miles": 0
      },
      {
        "level": 2,
        "name": "轨道补给站",
        "miles": 5
      },
      {
        "level": 3,
        "name": "月面货运站",
        "miles": 15
      },
      {
        "level": 4,
        "name": "星际中转港",
        "miles": 30
      },
      {
        "level": 5,
        "name": "月神补给基地",
        "miles": 60
      }
    ],
    "gift": {
      "ore": 50,
      "parts": 2,
      "coupons": 1
    },
    "themes": [
      {
        "name": "月球地标",
        "badges": [
          "静海",
          "澄海",
          "风暴洋",
          "雨海",
          "南极",
          "月桂树",
          "玉兔号",
          "环形山",
          "地球升起"
        ]
      },
      {
        "name": "航天器",
        "badges": [
          "雏鹰号",
          "鎏金号",
          "双舷号",
          "猎隼号",
          "铁壁号",
          "流光号",
          "旭日号",
          "天眼号",
          "月神号"
        ]
      },
      {
        "name": "月球神话",
        "badges": [
          "广寒宫",
          "吴刚",
          "月兔",
          "桂花酿",
          "望舒",
          "嫦娥",
          "桂冠",
          "玉盘",
          "婵娟"
        ]
      }
    ],
    "copy": {
      "sub": "航线 {miles} 趟 · 老主顾补给 {opened} 箱 · 纪念章 {got}/{total}",
      "shareBtn": "📤 请老主顾留箱并分享",
      "note": "跑够航线，老主顾留一箱人情补给 · 不限次数 · 不计分",
      "flyTitle": "🚚 货运站捎来补给…",
      "readyTip": "👆 点开看看",
      "openTitle": "🎉 补给箱开启！",
      "againBtn": "📤 再捎一箱",
      "closeBtn": "收下奖励",
      "stats": "航线 {miles} 趟 · 人情补给累计 {ore} 矿 · 留箱 {opened} 次 · 免修券 {coupons} 张 · 集齐礼包 {gifts} 次 · 当前主题「{theme}」"
    }
  },
  "daily": {
    "enabled": true,
    "seedSalt": 20261222,
    "targetStars": 3,
    "board": {
      "maxDays": 30,
      "topFive": 10,
      "copy": {
        "tab": "每日榜",
        "title": "📅 每日挑战纪录",
        "fiveTitle": "⭐ 最佳五星",
        "empty": "还没有每日挑战纪录，今天先来飞一局",
        "fiveEmpty": "还没有 5★ 高光，稳稳落一整局试试",
        "dayLine": "{date} · {stars} ★ · {score} 分 · {runs} 局",
        "done": "已达标",
        "pending": "未达标"
      }
    },
    "reward": {
      "enabled": true,
      "ore": 3,
      "label": "每日挑战"
    },
    "copy": {
      "title": "📅 每日挑战",
      "sub": "固定种子 · 同一天人人同图",
      "goal": "当日目标：成功着陆并达到 {stars} ★",
      "done": "今日已完成 · 最佳 {stars} ★",
      "open": "进入今日挑战"
    }
  },
  "achievements": {
    "enabled": true,
    "maxPerRun": 8,
    "reward": {
      "ore": 3
    },
    "items": [
      {
        "id": "first_zone",
        "title": "首航成功",
        "type": "firstClear",
        "ore": 3,
        "desc": "成功着陆任一矿区"
      },
      {
        "id": "all_zones",
        "title": "全域勘探",
        "type": "zonesCleared",
        "ore": 8,
        "desc": "解锁全部 5 个矿区"
      },
      {
        "id": "five_star",
        "title": "完美着陆",
        "type": "stars",
        "threshold": 5,
        "ore": 5,
        "desc": "单局达到 5 ★"
      },
      {
        "id": "flawless",
        "title": "无伤降落",
        "type": "flawless",
        "ore": 3,
        "desc": "全程未擦碰地形与陨石"
      },
      {
        "id": "near_miss",
        "title": "擦肩老手",
        "type": "nearMiss",
        "threshold": 5,
        "ore": 3,
        "desc": "累计擦肩 5 次"
      },
      {
        "id": "fuel_saver",
        "title": "省油机长",
        "type": "fuelSaver",
        "ore": 2,
        "desc": "拿到省油高光"
      },
      {
        "id": "fast_land",
        "title": "快落先锋",
        "type": "fast",
        "ore": 2,
        "desc": "拿到快落高光"
      },
      {
        "id": "line_steady",
        "title": "稳准成型",
        "type": "careerLine",
        "line": "steady",
        "ore": 4,
        "desc": "稳准倾向成型"
      },
      {
        "id": "line_rich",
        "title": "高产成型",
        "type": "careerLine",
        "line": "rich",
        "ore": 4,
        "desc": "高产倾向成型"
      },
      {
        "id": "line_agile",
        "title": "机动成型",
        "type": "careerLine",
        "line": "agile",
        "ore": 4,
        "desc": "机动倾向成型"
      }
    ],
    "copy": {
      "title": "🏅 成就图鉴",
      "count": "已解锁 {got}/{total}",
      "locked": "未解锁",
      "unlocked": "已解锁"
    }
  },
  "archive": {
    "enabled": true,
    "copy": {
      "title": "🧑‍🚀 机长档案",
      "style": "驾驶风格",
      "avgStars": "平均星级",
      "favPlatform": "最爱平台",
      "highlights": "高光累计"
    }
  },
  "codex": {
    "enabled": true,
    "platforms": [
      {
        "id": "main",
        "label": "标准台",
        "desc": "台面宽、矿量中等的常规落点"
      },
      {
        "id": "rich",
        "label": "高产台",
        "desc": "台面窄、矿脉丰厚的险台"
      },
      {
        "id": "buffer",
        "label": "缓冲台",
        "desc": "台面宽、矿量偏低的稳台"
      }
    ],
    "copy": {
      "title": "📖 图鉴",
      "platformSection": "着陆平台",
      "tagSection": "环境词条",
      "count": "已收集 {got}/{total}",
      "seen": "已见过",
      "locked": "未见过"
    }
  },
  "ads": {
    "enabled": false,
    "provider": "auto",
    "adUnits": {},
    "slots": {
      "doubleOre": {
        "perRun": 1,
        "perDay": 0,
        "label": "📺 看广告 · 本局矿石翻倍",
        "copy": "看完按本局已得矿石等额补发，不补零件"
      },
      "repairWaiver": {
        "perRun": 1,
        "perDay": 0,
        "label": "📺 看广告 · 免修一次",
        "copy": "看完返还本次维修费，不消耗免修券"
      },
      "supplyExtra": {
        "perRun": 0,
        "perDay": 1,
        "label": "📺 看广告 · 补给站再开一箱",
        "copy": "每日额外 1 箱，不占免费补给"
      },
      "revive": {
        "perRun": 1,
        "perDay": 0,
        "label": "📺 看广告 · 续命重试本局",
        "copy": "看完以同种子重开本局，每局限 1 次"
      }
    },
    "interstitial": {
      "minSessionSec": 30,
      "intervalSec": 60,
      "cooldownAfterRewardedSec": 60
    },
    "copy": {
      "unavailable": "广告暂不可用",
      "canceled": "未看完，奖励未发放",
      "rewarded": "感谢观看，奖励已到账"
    }
  }
};
})(typeof window !== "undefined" ? window : globalThis);
