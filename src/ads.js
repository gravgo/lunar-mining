// 登陆月球 v3.1 · IAA 广告适配层（与平台解耦）
// 离线 H5 / Electron 默认 stub：不可调起、不发奖；抖音构建置 ads.enabled=true 并提供 tt 全局对象后切 tt provider。
// 合规：看完才发奖；未看完 / 不可用返回明确 reason；广告不作为任何关卡或正常体验前置条件。
(function (root) {
  "use strict";

  function noop() {}

  // stub provider：离线兜底，永远不可用、不发奖
  function stubProvider() {
    return {
      name: "stub",
      ready: function () { return false; },
      showRewarded: function () {
        return Promise.resolve({ watched: false, reason: "unavailable" });
      }
    };
  }

  // 抖音 tt provider：激励视频 createRewardedVideoAd，onClose(res.isEnded) 判定看完
  // adUnitId 由 cfg.ads.adUnits[slot] 提供；真机联调在 douyin 移植阶段补。
  function ttProvider(cfg, tt) {
    var ads = cfg.ads || {};
    var adUnits = ads.adUnits || {};
    function cleanup(ad, handlers) {
      try {
        if (ad.offClose) ad.offClose(handlers.onClose);
        if (ad.offError) ad.offError(handlers.onError);
      } catch (e) { /* 忽略解绑异常 */ }
    }
    return {
      name: "tt",
      ready: function (slot) { return !!adUnits[slot]; },
      showRewarded: function (slot) {
        return new Promise(function (resolve) {
          var id = adUnits[slot];
          if (!id || typeof tt.createRewardedVideoAd !== "function") {
            resolve({ watched: false, reason: "unavailable" });
            return;
          }
          var ad;
          try { ad = tt.createRewardedVideoAd({ adUnitId: id }); }
          catch (e) { resolve({ watched: false, reason: "unavailable" }); return; }
          var settled = false;
          var handlers = {
            onClose: function (res) {
              if (settled) return; settled = true;
              cleanup(ad, handlers);
              resolve({ watched: !!(res && res.isEnded), reason: (res && res.isEnded) ? "ended" : "cancel" });
            },
            onError: function () {
              if (settled) return; settled = true;
              cleanup(ad, handlers);
              resolve({ watched: false, reason: "unavailable" });
            }
          };
          ad.onClose(handlers.onClose);
          ad.onError(handlers.onError);
          if (ad.load) ad.load();
          if (ad.show) ad.show();
        });
      }
    };
  }

  function resolveProvider(cfg, env) {
    var ads = (cfg && cfg.ads) || {};
    if (ads.enabled === false) {
      return { name: "disabled", ready: function () { return false; }, showRewarded: function () { return Promise.resolve({ watched: false, reason: "disabled" }); } };
    }
    var want = ads.provider || "auto";
    var host = (env && env.root) || root;
    var hasTT = typeof host.tt === "object" && host.tt && typeof host.tt.createRewardedVideoAd === "function";
    if (want === "tt" || (want === "auto" && hasTT)) return ttProvider(cfg, host.tt);
    return stubProvider();
  }

  // 插屏规则闸口（本轮只判定不弹；规则对齐 docs/15 §6.1）
  // state: { sessionStart: Number, lastInterstitialAt: Number, lastRewardedAt: Number }
  function maybeInterstitial(cfg, state, now) {
    var ads = (cfg && cfg.ads) || {};
    var ir = ads.interstitial || {};
    var minSec = ir.minSessionSec != null ? ir.minSessionSec : 30;
    var interval = ir.intervalSec != null ? ir.intervalSec : 60;
    var coolRewarded = ir.cooldownAfterRewardedSec != null ? ir.cooldownAfterRewardedSec : 60;
    if (!state) return false;
    var t = typeof now === "number" ? now : Date.now();
    if (typeof state.sessionStart === "number" && (t - state.sessionStart) / 1000 < minSec) return false;
    if (typeof state.lastInterstitialAt === "number" && (t - state.lastInterstitialAt) / 1000 < interval) return false;
    if (typeof state.lastRewardedAt === "number" && (t - state.lastRewardedAt) / 1000 < coolRewarded) return false;
    return true;
  }

  function createAds(cfg, env) {
    var provider = resolveProvider(cfg, env || {});
    return {
      provider: provider,
      isEnabled: function () { var a = (cfg && cfg.ads) || {}; return a.enabled !== false; },
      isReady: function (slot) { return provider.ready(slot); },
      showRewarded: function (slot) { return provider.showRewarded(slot); },
      maybeInterstitial: function (state, now) { return maybeInterstitial(cfg, state, now); },
      markRewardedShown: function (state, now) {
        if (state) { state.lastRewardedAt = typeof now === "number" ? now : Date.now(); }
      }
    };
  }

  root.Lunar = root.Lunar || {};
  root.Lunar.Ads = { createAds: createAds, resolveProvider: resolveProvider, maybeInterstitial: maybeInterstitial };
})(typeof window !== "undefined" ? window : globalThis);
