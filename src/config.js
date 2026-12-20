// 登陆月球 · 全局配置（v2.0 养成版；与 config/game.json 同步维护；file:// 下无法 fetch，故内联）
(function (root) {
  "use strict";
  root.LUNAR_CONFIG = {
    version: "2.0.0",
    meta: {
      title: "登陆月球",
      subtitle: "月面采矿养成",
      mode: "单机养成小游戏 / 2D 轻量物理",
      notice: "v2.0 养成版：去掉弹幕与直播互动，改为「飞船养成 + 手动着陆采矿关卡」。进度自动保存在本机本地存储。"
    },
    world: { width: 1080, height: 1920, groundBaseY: 1620, hudTop: 150 },
    physics: {
      gravity: 130,
      thrust: 620,
      rcsAccel: 150,
      rotateSpeed: 1.55,
      maxAngle: 0.62,
      fuelMax: 100,
      fuelPushPerSec: 11,
      fuelRcsPerSec: 4,
      fuelSteadyPerSec: 6,
      steadyDamp: 6,
      steadyVxDamp: 2.2,
      startX: 540,
      startVxRange: 24,
      timeLimit: 300,
      footHalfWidth: 34,
      shipHalfHeight: 44,
      safeMaxVy: 90,
      safeMaxVx: 60,
      safeMaxAngleDeg: 8
    },
    starRules: {
      three: { vy: 45, vx: 30, angleDeg: 4, offsetRatio: 0.35, minFuel: 15 },
      two: { vy: 65, vx: 45, angleDeg: 6, offsetRatio: 0.6 }
    },
    startResources: { ore: 30, parts: 0 },
    partOrder: ["engine", "tank", "gear", "stabilizer", "rcs", "drill"],
    parts: {
      engine: { name: "引擎", desc: "主推进推力 +8%/级，主推耗油 -0.4/s/级" },
      tank: { name: "燃料舱", desc: "燃料上限 +25/级" },
      gear: { name: "起落架", desc: "安全垂速 +5、横速 +4、倾角 +0.8°/级" },
      stabilizer: { name: "稳定器", desc: "姿态回正与横向阻尼 +12%/级" },
      rcs: { name: "侧推喷口", desc: "侧喷加速度 +15、转向角速度 +0.08/级" },
      drill: { name: "钻探机", desc: "矿石产量 +12%/级，每 3 级月核零件 +1" }
    },
    partMaxLevel: 6,
    upgrade: { oreBase: 20, orePow: 1.3, partsFromLevel: 4, partsStep: 1 },
    modifiers: {
      engineThrustPerLevel: 0.08,
      engineFuelSavePerLevel: 0.4,
      minPushFuelPerSec: 7,
      tankFuelPerLevel: 25,
      gearVyPerLevel: 5,
      gearVxPerLevel: 4,
      gearAnglePerLevel: 0.8,
      stabilizerPerLevel: 0.12,
      rcsAccelPerLevel: 15,
      rcsRotatePerLevel: 0.08,
      drillOrePerLevel: 0.12,
      drillPartsEvery: 3
    },
    economy: { starMult: [1.0, 1.3, 1.6], firstClearOreMult: 0.5 },
    zones: {
      calm: { name: "静海平原", tier: 1, safeWidth: 190, widthJitter: 14, pits: 1, peaks: 1, ores: 1, startY: 330, startVxRange: 16, gravity: 130, baseOre: 20, baseParts: 0, repairCost: 3, unlockScore: 0, desc: "平坦开阔，适合新飞船试落" },
      hills: { name: "澄海丘陵", tier: 2, safeWidth: 150, widthJitter: 14, pits: 2, peaks: 1, ores: 2, startY: 290, startVxRange: 24, gravity: 130, baseOre: 40, baseParts: 0, repairCost: 6, unlockScore: 8, desc: "丘陵与陨石坑交错，产出翻倍" },
      storm: { name: "风暴洋裂谷", tier: 3, safeWidth: 110, widthJitter: 12, pits: 3, peaks: 2, ores: 2, startY: 250, startVxRange: 30, gravity: 135, baseOre: 70, baseParts: 1, repairCost: 10, unlockScore: 14, desc: "裂谷深处埋着月核零件" },
      rain: { name: "雨海矿脉", tier: 4, safeWidth: 90, widthJitter: 10, pits: 3, peaks: 2, ores: 3, startY: 230, startVxRange: 36, gravity: 142, baseOre: 110, baseParts: 2, repairCost: 16, unlockScore: 22, desc: "矿脉密集，着陆区窄小" },
      south: { name: "南极-艾特肯", tier: 5, safeWidth: 76, widthJitter: 8, pits: 3, peaks: 3, ores: 3, startY: 210, startVxRange: 42, gravity: 150, baseOre: 170, baseParts: 4, repairCost: 24, unlockScore: 30, desc: "最终试炼：高重力、窄着陆区、强初始横速" }
    },
    zoneOrder: ["calm", "hills", "storm", "rain", "south"],
    startZone: "calm",
    saveKey: "lunar_mining_v2_save",
    logicHz: 60
  };
})(typeof window !== "undefined" ? window : globalThis);