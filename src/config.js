// 登陆月球 · 全局配置（v2.3.3；与 config/game.json 同步维护；file:// 下无法 fetch，故内联）
(function (root) {
  "use strict";
  root.LUNAR_CONFIG = {
  "version": "2.3.3",
  "meta": {
    "title": "登陆月球",
    "subtitle": "月面采矿养成",
    "mode": "单机养成小游戏 / 2D 轻量物理",
    "notice": "v2.3 五项新功能版：金句贴纸 2 秒、空中陨石（3 级矿区起加压）、飞船 9 级（部件 Lv.1~9，评分 6~54，9 档外观）、离线 AI 升级助手（零 Token）、本机排行榜；失败特效增强（火球 / 冲击波 / 震屏 / 裂痕 / 合成音）；离线文案 198 条；v2.3.1：船坞手动升级部件默认收起为一个按钮，点击展开。v2.3.2：UI 体验打磨版（手机端调试入口移到右下角不遮挡、部件入口更顺手、矿区解锁进度条、重置存档二次确认、整体视觉分层提亮）。v2.3.3：船坞 UI 二次打磨（AI 升级助手卡片放大为主面板、推荐升级结构化展示、手动部件收起为紧凑短条，不再占半屏）。"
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
    "fuelMax": 100,
    "fuelPushPerSec": 11,
    "fuelStrafePerSec": 4,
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
    "three": {
      "vy": 45,
      "vx": 30,
      "offsetRatio": 0.35,
      "minFuel": 15
    },
    "two": {
      "vy": 65,
      "vx": 45,
      "offsetRatio": 0.6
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
      "desc": "主推进推力 +8%/级，主推耗油 -0.4/s/级"
    },
    "tank": {
      "name": "燃料舱",
      "desc": "燃料上限 +25/级"
    },
    "gear": {
      "name": "起落架",
      "desc": "着陆缓冲：安全垂速 +5、安全横速 +4/级"
    },
    "stabilizer": {
      "name": "稳定器",
      "desc": "自动稳姿：松开方向键后横向自动刹停，阻尼 +0.12/s/级"
    },
    "rcs": {
      "name": "侧推喷口",
      "desc": "左右平移加速度 +25/级"
    },
    "drill": {
      "name": "钻探机",
      "desc": "矿石 +12%/级；4、7 级各 +1 零件，9 级再 +1（满级共 +3）"
    }
  },
  "partMaxLevel": 9,
  "upgrade": {
    "oreBase": 20,
    "orePow": 1.3,
    "partsFromLevel": 4,
    "partsStep": 1
  },
  "modifiers": {
    "engineThrustPerLevel": 0.08,
    "engineFuelSavePerLevel": 0.4,
    "minPushFuelPerSec": 7,
    "tankFuelPerLevel": 25,
    "gearVyPerLevel": 5,
    "gearVxPerLevel": 4,
    "stabilizerDampPerLevel": 0.12,
    "rcsAccelPerLevel": 25,
    "drillOrePerLevel": 0.12,
    "drillPartsEvery": 3,
    "drillPartsLevel9Bonus": 1
  },
  "economy": {
    "starMult": [
      1,
      1.3,
      1.6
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
      "startY": 330,
      "startVxRange": 16,
      "gravity": 130,
      "baseOre": 20,
      "baseParts": 0,
      "repairCost": 3,
      "unlockScore": 0,
      "desc": "平坦开阔，适合新飞船试落"
    },
    "hills": {
      "name": "澄海丘陵",
      "tier": 2,
      "safeWidth": 150,
      "widthJitter": 14,
      "pits": 2,
      "peaks": 1,
      "ores": 2,
      "startY": 290,
      "startVxRange": 24,
      "gravity": 130,
      "baseOre": 40,
      "baseParts": 0,
      "repairCost": 6,
      "unlockScore": 12,
      "desc": "丘陵与陨石坑交错，产出翻倍"
    },
    "storm": {
      "name": "风暴洋裂谷",
      "tier": 3,
      "safeWidth": 110,
      "widthJitter": 12,
      "pits": 3,
      "peaks": 2,
      "ores": 2,
      "startY": 250,
      "startVxRange": 30,
      "gravity": 135,
      "baseOre": 70,
      "baseParts": 1,
      "repairCost": 10,
      "unlockScore": 21,
      "desc": "裂谷深处埋着月核零件"
    },
    "rain": {
      "name": "雨海矿脉",
      "tier": 4,
      "safeWidth": 90,
      "widthJitter": 10,
      "pits": 3,
      "peaks": 2,
      "ores": 3,
      "startY": 230,
      "startVxRange": 36,
      "gravity": 142,
      "baseOre": 110,
      "baseParts": 2,
      "repairCost": 16,
      "unlockScore": 33,
      "desc": "矿脉密集，着陆区窄小"
    },
    "south": {
      "name": "南极-艾特肯",
      "tier": 5,
      "safeWidth": 76,
      "widthJitter": 8,
      "pits": 3,
      "peaks": 3,
      "ores": 3,
      "startY": 210,
      "startVxRange": 42,
      "gravity": 150,
      "baseOre": 170,
      "baseParts": 4,
      "repairCost": 24,
      "unlockScore": 45,
      "desc": "最终试炼：高重力、窄着陆区、强初始横速"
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
    "byShipLevel": false,
    "zones": {
      "calm": {
        "intervalMin": 4.6,
        "intervalMax": 6.4,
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
        "intervalMin": 3.6,
        "intervalMax": 5.2,
        "vyMin": 180,
        "vyMax": 250,
        "vxRatio": 0.3,
        "radiusMin": 26,
        "radiusMax": 38,
        "maxAlive": 1,
        "doubleChance": 0,
        "firstDelay": 2
      },
      "storm": {
        "intervalMin": 2.4,
        "intervalMax": 3.6,
        "vyMin": 220,
        "vyMax": 300,
        "vxRatio": 0.38,
        "radiusMin": 28,
        "radiusMax": 42,
        "maxAlive": 2,
        "doubleChance": 0.1,
        "firstDelay": 1.6
      },
      "rain": {
        "intervalMin": 1.8,
        "intervalMax": 2.8,
        "vyMin": 260,
        "vyMax": 350,
        "vxRatio": 0.45,
        "radiusMin": 30,
        "radiusMax": 46,
        "maxAlive": 3,
        "doubleChance": 0.18,
        "firstDelay": 1.4
      },
      "south": {
        "intervalMin": 1.3,
        "intervalMax": 2.1,
        "vyMin": 300,
        "vyMax": 410,
        "vxRatio": 0.55,
        "radiusMin": 32,
        "radiusMax": 50,
        "maxAlive": 3,
        "doubleChance": 0.28,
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
        1.3,
        1.6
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
    }
  }
};
})(typeof window !== "undefined" ? window : globalThis);
