(function (global) {
  'use strict';

  var SM = (global.SpaceMerge = global.SpaceMerge || {});

  // Set your Yandex Metrica counter ID from https://metrika.yandex.ru (e.g. 98765432).
  // When 0, zero external network scripts are loaded (100% safe for moderation & offline).
  var METRICA_ID = Number(global.SPACE_MERGE_METRICA_ID || 115198996);
  var TELEMETRY_KEY = 'space_merge_telemetry_v1';

  var initialized = false;
  var runStartAt = 0;
  var firstDropSent = false;
  var firstMergeSent = false;
  var jsErrorsThisSession = 0;

  function defaultTelemetry() {
    return {
      sessions: 0,
      gamesStarted: 0,
      firstDrops: 0,
      firstMerges: 0,
      totalDrops: 0,
      totalMerges: 0,
      highestTier: 0,
      boosterUses: { shake: 0, zap: 0, evolve: 0 },
      rewardedCompleted: 0,
      interstitialShown: 0,
      atlasOpens: 0,
      secondChances: 0,
      dailyClaims: 0,
      questsCompleted: 0,
      skinsUnlocked: 0,
      reviewPrompts: 0,
      iapPurchases: 0,
      lastPlatform: 'web',
      platformSessions: { yandex: 0, vk: 0, ok: 0, playgama: 0, telegram: 0, web: 0 },
      jsErrors: 0,
      lastUpdated: '',
      recentEvents: []
    };
  }

  function readTelemetry() {
    var base = defaultTelemetry();
    try {
      var raw = global.localStorage.getItem(TELEMETRY_KEY);
      if (!raw) return base;
      var parsed = JSON.parse(raw);
      for (var k in base) {
        if (Object.prototype.hasOwnProperty.call(parsed, k) && parsed[k] !== undefined) {
          base[k] = parsed[k];
        }
      }
      if (!base.boosterUses || typeof base.boosterUses !== 'object') {
        base.boosterUses = { shake: 0, zap: 0, evolve: 0 };
      }
      if (!base.platformSessions || typeof base.platformSessions !== 'object') {
        base.platformSessions = { yandex: 0, vk: 0, ok: 0, playgama: 0, telegram: 0, web: 0 };
      }
      if (!Array.isArray(base.recentEvents)) base.recentEvents = [];
    } catch (e) {}
    return base;
  }

  function writeTelemetry(t) {
    try {
      t.lastUpdated = new Date().toISOString();
      if (t.recentEvents.length > 30) {
        t.recentEvents = t.recentEvents.slice(t.recentEvents.length - 30);
      }
      global.localStorage.setItem(TELEMETRY_KEY, JSON.stringify(t));
    } catch (e) {}
  }

  function loadMetricaScript(id) {
    if (!id || id <= 0) return;
    var proto = global.location && global.location.protocol;
    if (proto !== 'http:' && proto !== 'https:') return;

    if (!global.ym) {
      global.ym = function () {
        (global.ym.a = global.ym.a || []).push(arguments);
      };
      global.ym.l = Number(new Date());
    }

    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://mc.yandex.ru/metrika/tag.js?id=' + id;
    s.onerror = function () {};
    var first = document.getElementsByTagName('script')[0];
    if (first && first.parentNode) {
      first.parentNode.insertBefore(s, first);
    } else if (document.head) {
      document.head.appendChild(s);
    }

    try {
      global.ym(id, 'init', {
        clickmap: false,
        trackLinks: false,
        accurateTrackBounce: true,
        webvisor: false
      });
    } catch (e) {}
  }

  function pushGoal(name, params, mutateFn) {
    var t = readTelemetry();
    if (mutateFn) mutateFn(t);
    t.recentEvents.push({
      name: name,
      params: params || {},
      at: new Date().toISOString()
    });
    writeTelemetry(t);

    if (METRICA_ID > 0 && typeof global.ym === 'function') {
      try {
        global.ym(METRICA_ID, 'reachGoal', name, params || {});
      } catch (e) {}
    }
  }

  function handleError(message) {
    if (jsErrorsThisSession >= 5) return;
    jsErrorsThisSession += 1;
    pushGoal('js_error', { msg: String(message || 'unknown').slice(0, 120) }, function (t) {
      t.jsErrors = (t.jsErrors || 0) + 1;
    });
  }

  SM.Analytics = {
    init: function () {
      if (initialized) return;
      initialized = true;
      if (METRICA_ID > 0) {
        loadMetricaScript(METRICA_ID);
      }
      global.addEventListener('error', function (e) {
        handleError(e && e.message);
      });
      global.addEventListener('unhandledrejection', function (e) {
        handleError(e && e.reason ? (e.reason.message || e.reason) : 'promise_rejection');
      });
    },

    getMetricaId: function () {
      return METRICA_ID;
    },

    trackSessionStart: function (lang, platform) {
      var plat = platform || (SM.PlatformSDK && SM.PlatformSDK.getPlatformId ? SM.PlatformSDK.getPlatformId() : 'web');
      if (METRICA_ID > 0 && typeof global.ym === 'function') {
        try {
          global.ym(METRICA_ID, 'params', { platform: plat, lang: lang || 'ru' });
        } catch (e) {}
      }
      pushGoal('session_start', { lang: lang || 'ru', platform: plat }, function (t) {
        t.sessions = (t.sessions || 0) + 1;
        t.lastPlatform = plat;
        if (!t.platformSessions || typeof t.platformSessions !== 'object') {
          t.platformSessions = { yandex: 0, vk: 0, ok: 0, playgama: 0, telegram: 0, web: 0 };
        }
        t.platformSessions[plat] = (t.platformSessions[plat] || 0) + 1;
      });
    },

    trackGameStart: function () {
      runStartAt = Date.now();
      firstDropSent = false;
      firstMergeSent = false;
      pushGoal('game_start', {}, function (t) {
        t.gamesStarted = (t.gamesStarted || 0) + 1;
      });
    },

    trackDrop: function () {
      var isFirst = !firstDropSent;
      if (isFirst) {
        firstDropSent = true;
        pushGoal('first_drop', {}, function (t) {
          t.firstDrops = (t.firstDrops || 0) + 1;
          t.totalDrops = (t.totalDrops || 0) + 1;
        });
      } else {
        var t = readTelemetry();
        t.totalDrops = (t.totalDrops || 0) + 1;
        writeTelemetry(t);
      }
    },

    trackMerge: function (tier) {
      var isFirst = !firstMergeSent;
      if (isFirst) {
        firstMergeSent = true;
        pushGoal('first_merge', { tier: tier }, function (t) {
          t.firstMerges = (t.firstMerges || 0) + 1;
          t.totalMerges = (t.totalMerges || 0) + 1;
          if (tier > (t.highestTier || 0)) t.highestTier = tier;
        });
      } else {
        var t = readTelemetry();
        t.totalMerges = (t.totalMerges || 0) + 1;
        if (tier > (t.highestTier || 0)) t.highestTier = tier;
        writeTelemetry(t);
      }
    },

    trackDiscovery: function (tier) {
      pushGoal('planet_discovered', { tier: tier }, function (t) {
        if (tier > (t.highestTier || 0)) t.highestTier = tier;
      });
    },

    trackSupernova: function () {
      pushGoal('supernova', {});
    },

    trackBooster: function (type, fromReward) {
      pushGoal('booster_used', { type: type, fromReward: !!fromReward }, function (t) {
        if (!t.boosterUses) t.boosterUses = { shake: 0, zap: 0, evolve: 0 };
        t.boosterUses[type] = (t.boosterUses[type] || 0) + 1;
      });
    },

    trackRewarded: function (placement) {
      pushGoal('rewarded_completed', { placement: placement || 'unknown' }, function (t) {
        t.rewardedCompleted = (t.rewardedCompleted || 0) + 1;
      });
    },

    trackInterstitial: function () {
      pushGoal('interstitial_shown', {}, function (t) {
        t.interstitialShown = (t.interstitialShown || 0) + 1;
      });
    },

    trackAtlasOpen: function () {
      pushGoal('atlas_opened', {}, function (t) {
        t.atlasOpens = (t.atlasOpens || 0) + 1;
      });
    },

    trackSecondChance: function () {
      pushGoal('second_chance_used', {}, function (t) {
        t.secondChances = (t.secondChances || 0) + 1;
      });
    },

    trackDailyClaim: function (day) {
      pushGoal('daily_claimed', { day: day || 1 }, function (t) {
        t.dailyClaims = (t.dailyClaims || 0) + 1;
      });
    },

    trackQuestComplete: function (questId) {
      pushGoal('quest_completed', { quest: questId || '' }, function (t) {
        t.questsCompleted = (t.questsCompleted || 0) + 1;
      });
    },

    trackSkinUnlock: function (skinId, viaAd) {
      pushGoal('skin_unlocked', { skin: skinId || '', viaAd: !!viaAd }, function (t) {
        t.skinsUnlocked = (t.skinsUnlocked || 0) + 1;
      });
    },

    trackCsiReviewPrompt: function () {
      pushGoal('csi_review_prompt', {}, function (t) {
        t.reviewPrompts = (t.reviewPrompts || 0) + 1;
      });
    },

    trackIapPurchase: function (itemId) {
      pushGoal('iap_purchased', { item: itemId || '' }, function (t) {
        t.iapPurchases = (t.iapPurchases || 0) + 1;
      });
    },

    trackGameOver: function (info) {
      var o = info || {};
      var dur = runStartAt ? Math.round((Date.now() - runStartAt) / 1000) : 0;
      pushGoal('game_over', {
        score: o.score || 0,
        maxTier: o.maxTier || 0,
        durationSec: dur
      });
    }
  };
})(window);
