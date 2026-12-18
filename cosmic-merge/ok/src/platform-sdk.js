(function (global) {
  'use strict';

  var SM = (global.SpaceMerge = global.SpaceMerge || {});
  var STORAGE_KEY = 'space_merge_misha_save_v1';

  var platformId = 'web';
  var ysdk = null;
  var yPlayer = null;
  var vkReady = false;
  var vkRewardReady = false;
  var okReady = false;
  var playgamaReady = false;
  var tgApp = null;
  var isLive = false;
  var readyCalled = false;
  var gameplayActive = false;
  var pauseCb = null;
  var resumeCb = null;
  var okAdCallback = null;
  var pgInterstitialCb = null;
  var pgRewardCb = null;

  // CSI & LTV Guardrails (applied uniformly across all studio games)
  var INTERSTITIAL_COOLDOWN_MS = 150000; // >= 2.5 min between forced ads
  var FIRST_SESSION_GRACE_MS = 120000;   // >= 2 min grace period from boot
  var bootAt = Date.now();
  var lastInterstitialAt = 0;
  var noAdsPurchased = false;
  var reviewPrompted = false;

  function defaultData() {
    return {
      bestScore: 0,
      discoveredMaxTier: 4,
      discoveredTiers: [0, 1, 2, 3, 4],
      soundMuted: false,
      noAds: false,
      dailyStreak: 0,
      lastDailyClaim: '',
      unlockedSkins: ['classic'],
      activeSkin: 'classic',
      totalQuestsCompleted: 0,
      bankedBoosters: { shake: 0, zap: 0, evolve: 0 }
    };
  }

  function normalizeBanked(obj) {
    var b = obj && typeof obj === 'object' ? obj : {};
    return {
      shake: Math.max(0, Number(b.shake) || 0),
      zap: Math.max(0, Number(b.zap) || 0),
      evolve: Math.max(0, Number(b.evolve) || 0)
    };
  }

  function normalizeSkins(list) {
    var map = { classic: true };
    if (Array.isArray(list)) {
      for (var i = 0; i < list.length; i++) {
        if (list[i] === 'classic' || list[i] === 'frost' || list[i] === 'solar') {
          map[list[i]] = true;
        }
      }
    }
    var out = [];
    if (map.classic) out.push('classic');
    if (map.frost) out.push('frost');
    if (map.solar) out.push('solar');
    return out;
  }

  function readLocal() {
    var base = defaultData();
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      var parsed = JSON.parse(raw);
      if (typeof parsed.bestScore === 'number') base.bestScore = parsed.bestScore;
      if (typeof parsed.discoveredMaxTier === 'number') base.discoveredMaxTier = parsed.discoveredMaxTier;
      if (Array.isArray(parsed.discoveredTiers)) base.discoveredTiers = parsed.discoveredTiers;
      if (typeof parsed.soundMuted === 'boolean') base.soundMuted = parsed.soundMuted;
      if (typeof parsed.noAds === 'boolean') base.noAds = parsed.noAds;
      if (base.noAds) noAdsPurchased = true;
      if (typeof parsed.dailyStreak === 'number') base.dailyStreak = Math.max(0, parsed.dailyStreak);
      if (typeof parsed.lastDailyClaim === 'string') base.lastDailyClaim = parsed.lastDailyClaim;
      if (Array.isArray(parsed.unlockedSkins)) base.unlockedSkins = normalizeSkins(parsed.unlockedSkins);
      if (typeof parsed.activeSkin === 'string' && base.unlockedSkins.indexOf(parsed.activeSkin) !== -1) {
        base.activeSkin = parsed.activeSkin;
      }
      if (typeof parsed.totalQuestsCompleted === 'number') {
        base.totalQuestsCompleted = Math.max(0, parsed.totalQuestsCompleted);
      }
      if (parsed.bankedBoosters) base.bankedBoosters = normalizeBanked(parsed.bankedBoosters);
    } catch (e) {}
    return base;
  }

  function writeLocal(data) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {}
  }

  function mergeSave(localData, cloudData) {
    if (!cloudData || typeof cloudData !== 'object') return localData;
    var map = {};
    var i;
    for (i = 0; i < (localData.discoveredTiers || []).length; i++) {
      map[localData.discoveredTiers[i]] = true;
    }
    for (i = 0; i < (cloudData.discoveredTiers || []).length; i++) {
      map[cloudData.discoveredTiers[i]] = true;
    }
    var mergedList = [];
    for (var k in map) {
      if (Object.prototype.hasOwnProperty.call(map, k)) {
        mergedList.push(Number(k));
      }
    }
    mergedList.sort(function (a, b) { return a - b; });

    var mergedSkins = normalizeSkins((localData.unlockedSkins || []).concat(cloudData.unlockedSkins || []));
    var activeSkin = localData.activeSkin || 'classic';
    if (cloudData.activeSkin && mergedSkins.indexOf(cloudData.activeSkin) !== -1 && !localData.activeSkin) {
      activeSkin = cloudData.activeSkin;
    }
    if (mergedSkins.indexOf(activeSkin) === -1) activeSkin = 'classic';

    var localDate = localData.lastDailyClaim || '';
    var cloudDate = typeof cloudData.lastDailyClaim === 'string' ? cloudData.lastDailyClaim : '';
    var useCloudDaily = cloudDate > localDate;
    var lb = normalizeBanked(localData.bankedBoosters);
    var cb = normalizeBanked(cloudData.bankedBoosters);

    var mergedNoAds = !!(localData.noAds || cloudData.noAds);
    if (mergedNoAds) noAdsPurchased = true;

    return {
      bestScore: Math.max(localData.bestScore || 0, cloudData.bestScore || 0),
      discoveredMaxTier: Math.max(localData.discoveredMaxTier || 4, cloudData.discoveredMaxTier || 4),
      discoveredTiers: mergedList,
      soundMuted: typeof cloudData.soundMuted === 'boolean' ? cloudData.soundMuted : !!localData.soundMuted,
      noAds: mergedNoAds,
      dailyStreak: useCloudDaily ? Math.max(0, Number(cloudData.dailyStreak) || 0) : Math.max(0, Number(localData.dailyStreak) || 0),
      lastDailyClaim: useCloudDaily ? cloudDate : localDate,
      unlockedSkins: mergedSkins,
      activeSkin: activeSkin,
      totalQuestsCompleted: Math.max(localData.totalQuestsCompleted || 0, Number(cloudData.totalQuestsCompleted) || 0),
      bankedBoosters: {
        shake: Math.max(lb.shake, cb.shake),
        zap: Math.max(lb.zap, cb.zap),
        evolve: Math.max(lb.evolve, cb.evolve)
      }
    };
  }

  function getMetaPlatform() {
    var meta = document.querySelector('meta[name="game-platform"]');
    return meta && meta.content ? meta.content.trim().toLowerCase() : 'auto';
  }

  function getQueryParam(name) {
    try {
      var params = new URLSearchParams(global.location.search || '');
      return params.get(name);
    } catch (e) {
      return null;
    }
  }

  function isLocalEnvironment() {
    var proto = global.location && global.location.protocol;
    var host = global.location && global.location.hostname;
    if (proto === 'file:') return true;
    if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') return true;
    return false;
  }

  function waitForGlobal(checkFn, timeoutMs) {
    return new Promise(function (resolve) {
      var found = checkFn();
      if (found) {
        resolve(found);
        return;
      }
      if (isLocalEnvironment()) {
        resolve(null);
        return;
      }
      var elapsed = 0;
      var step = 60;
      var timer = global.setInterval(function () {
        elapsed += step;
        var res = checkFn();
        if (res) {
          global.clearInterval(timer);
          resolve(res);
        } else if (elapsed >= timeoutMs) {
          global.clearInterval(timer);
          resolve(null);
        }
      }, step);
    });
  }

  function detectAutoPlatform() {
    if (global.YaGames && typeof global.YaGames.init === 'function') return 'yandex';
    if (global.vkBridge && typeof global.vkBridge.send === 'function') return 'vk';
    if (global.FAPI && typeof global.FAPI.init === 'function') return 'ok';
    if (global.bridge && typeof global.bridge.initialize === 'function') return 'playgama';
    if (global.Telegram && global.Telegram.WebApp && global.Telegram.WebApp.initData) return 'telegram';
    return 'web';
  }

  function initYandex(localData) {
    return waitForGlobal(function () {
      return global.YaGames && typeof global.YaGames.init === 'function' ? global.YaGames : null;
    }, 1500).then(function (YaGamesLib) {
      if (!YaGamesLib) {
        return { isLive: false, lang: (global.navigator && global.navigator.language) || 'ru', data: localData };
      }
      return YaGamesLib.init().then(function (sdk) {
        ysdk = sdk;
        isLive = true;

        if (typeof ysdk.on === 'function') {
          try {
            ysdk.on('game_api_pause', function () { if (pauseCb) pauseCb(); });
            ysdk.on('game_api_resume', function () { if (resumeCb) resumeCb(); });
          } catch (e) {}
        }

        var detectedLang = 'ru';
        try {
          if (ysdk.environment && ysdk.environment.i18n && ysdk.environment.i18n.lang) {
            detectedLang = ysdk.environment.i18n.lang;
          }
        } catch (e) {}

        SM.PlatformSDK.showBannerAdv();

        if (typeof ysdk.getPlayer !== 'function') {
          return { isLive: true, lang: detectedLang, data: localData };
        }
        return ysdk.getPlayer({ scopes: false }).then(function (p) {
          yPlayer = p;
          if (typeof yPlayer.getData !== 'function') {
            return { isLive: true, lang: detectedLang, data: localData };
          }
          return yPlayer.getData([
            'bestScore',
            'discoveredMaxTier',
            'discoveredTiers',
            'soundMuted',
            'noAds',
            'dailyStreak',
            'lastDailyClaim',
            'unlockedSkins',
            'activeSkin',
            'totalQuestsCompleted',
            'bankedBoosters'
          ])
            .then(function (cloudData) {
              var merged = mergeSave(localData, cloudData);
              writeLocal(merged);
              return { isLive: true, lang: detectedLang, data: merged };
            })
            .catch(function () {
              return { isLive: true, lang: detectedLang, data: localData };
            });
        }).catch(function () {
          return { isLive: true, lang: detectedLang, data: localData };
        });
      }).catch(function () {
        return { isLive: false, lang: (global.navigator && global.navigator.language) || 'ru', data: localData };
      });
    });
  }

  function checkVkAdsAvailability() {
    if (!global.vkBridge) return;
    try {
      global.vkBridge.send('VKWebAppCheckNativeAds', { ad_format: 'interstitial' }).catch(function () {});
      global.vkBridge.send('VKWebAppCheckNativeAds', { ad_format: 'reward' }).then(function (d) {
        vkRewardReady = !!(d && d.result);
      }).catch(function () {});
    } catch (e) {}
  }

  function initVK(localData) {
    return waitForGlobal(function () {
      return global.vkBridge && typeof global.vkBridge.send === 'function' ? global.vkBridge : null;
    }, 1800).then(function (vk) {
      var lang = getQueryParam('vk_language') || (global.navigator && global.navigator.language) || 'ru';
      if (!vk) {
        return { isLive: false, lang: lang, data: localData };
      }
      var initPromise = vk.send('VKWebAppInit');
      var timeoutPromise = new Promise(function (_, reject) {
        global.setTimeout(function () { reject(new Error('VKWebAppInit timeout')); }, 2000);
      });
      return Promise.race([initPromise, timeoutPromise]).then(function () {
        vkReady = true;
        isLive = true;

        if (typeof vk.subscribe === 'function') {
          vk.subscribe(function (ev) {
            if (!ev || !ev.detail) return;
            if (ev.detail.type === 'VKWebAppViewHide' && pauseCb) pauseCb();
            if (ev.detail.type === 'VKWebAppViewRestore' && resumeCb) resumeCb();
          });
        }

        checkVkAdsAvailability();
        SM.PlatformSDK.showBannerAdv();

        return vk.send('VKWebAppStorageGet', { keys: [STORAGE_KEY] }).then(function (res) {
          if (res && Array.isArray(res.keys) && res.keys[0] && res.keys[0].value) {
            var cloud = JSON.parse(res.keys[0].value);
            var merged = mergeSave(localData, cloud);
            writeLocal(merged);
            return { isLive: true, lang: lang, data: merged };
          }
          return { isLive: true, lang: lang, data: localData };
        }).catch(function () {
          return { isLive: true, lang: lang, data: localData };
        });
      }).catch(function () {
        return { isLive: false, lang: lang, data: localData };
      });
    });
  }

  function initOK(localData) {
    return waitForGlobal(function () {
      return global.FAPI && typeof global.FAPI.init === 'function' ? global.FAPI : null;
    }, 1800).then(function (fapi) {
      var lang = getQueryParam('lang') || (global.navigator && global.navigator.language) || 'ru';
      if (!fapi) {
        return { isLive: false, lang: lang, data: localData };
      }
      return new Promise(function (resolve) {
        var apiServer = getQueryParam('api_server') || '';
        var apiConn = getQueryParam('apiconnection') || '';

        global.API_callback = function (method, result, data) {
          if (method === 'showAd' || method === 'showLoadedAd') {
            if (resumeCb) resumeCb();
            if (okAdCallback) {
              var cb = okAdCallback;
              okAdCallback = null;
              cb(result === 'ok', data);
            }
          }
        };

        try {
          fapi.init(apiServer, apiConn, function () {
            okReady = true;
            isLive = true;
            resolve({ isLive: true, lang: lang, data: localData });
          }, function () {
            resolve({ isLive: false, lang: lang, data: localData });
          });
        } catch (e) {
          resolve({ isLive: false, lang: lang, data: localData });
        }
      });
    });
  }

  function initPlaygama(localData) {
    return waitForGlobal(function () {
      return global.bridge && typeof global.bridge.initialize === 'function' ? global.bridge : null;
    }, 2000).then(function (br) {
      var fallbackLang = (global.navigator && global.navigator.language) || 'en';
      if (!br) {
        return { isLive: false, lang: fallbackLang, data: localData };
      }
      return br.initialize().then(function () {
        playgamaReady = true;
        isLive = true;
        var lang = (br.platform && br.platform.language) || fallbackLang;

        if (br.advertisement && typeof br.advertisement.on === 'function') {
          try {
            br.advertisement.on('interstitial_state_changed', function (st) {
              if (st === 'opened' && pauseCb) pauseCb();
              if ((st === 'closed' || st === 'failed') && pgInterstitialCb) {
                var cb = pgInterstitialCb;
                pgInterstitialCb = null;
                if (resumeCb) resumeCb();
                cb();
              }
            });
            br.advertisement.on('rewarded_state_changed', function (st) {
              if (st === 'opened' && pauseCb) pauseCb();
              if (st === 'rewarded' && pgRewardCb && pgRewardCb.onRewarded) {
                pgRewardCb.onRewarded();
              }
              if ((st === 'closed' || st === 'failed') && pgRewardCb) {
                var rCb = pgRewardCb;
                pgRewardCb = null;
                if (resumeCb) resumeCb();
                if (rCb.onClose) rCb.onClose(st === 'closed');
              }
            });
          } catch (e) {}
        }

        if (br.storage && typeof br.storage.get === 'function') {
          return br.storage.get([STORAGE_KEY]).then(function (values) {
            if (Array.isArray(values) && values[0]) {
              var parsed = typeof values[0] === 'string' ? JSON.parse(values[0]) : values[0];
              var merged = mergeSave(localData, parsed);
              writeLocal(merged);
              return { isLive: true, lang: lang, data: merged };
            }
            return { isLive: true, lang: lang, data: localData };
          }).catch(function () {
            return { isLive: true, lang: lang, data: localData };
          });
        }
        return { isLive: true, lang: lang, data: localData };
      }).catch(function () {
        return { isLive: false, lang: fallbackLang, data: localData };
      });
    });
  }

  function initTelegram(localData) {
    return waitForGlobal(function () {
      return global.Telegram && global.Telegram.WebApp ? global.Telegram.WebApp : null;
    }, 1500).then(function (wa) {
      var lang = (global.navigator && global.navigator.language) || 'ru';
      if (!wa) {
        return { isLive: false, lang: lang, data: localData };
      }
      tgApp = wa;
      isLive = true;
      try {
        wa.ready();
        wa.expand();
        if (typeof wa.setHeaderColor === 'function') wa.setHeaderColor('#07101F');
        if (typeof wa.setBackgroundColor === 'function') wa.setBackgroundColor('#07101F');
        if (wa.initDataUnsafe && wa.initDataUnsafe.user && wa.initDataUnsafe.user.language_code) {
          lang = wa.initDataUnsafe.user.language_code;
        }
      } catch (e) {}

      if (wa.CloudStorage && typeof wa.CloudStorage.getItem === 'function') {
        return new Promise(function (resolve) {
          try {
            wa.CloudStorage.getItem(STORAGE_KEY, function (err, val) {
              if (!err && val) {
                try {
                  var cloud = JSON.parse(val);
                  var merged = mergeSave(localData, cloud);
                  writeLocal(merged);
                  resolve({ isLive: true, lang: lang, data: merged });
                  return;
                } catch (e) {}
              }
              resolve({ isLive: true, lang: lang, data: localData });
            });
          } catch (e) {
            resolve({ isLive: true, lang: lang, data: localData });
          }
        });
      }
      return { isLive: true, lang: lang, data: localData };
    });
  }

  SM.PlatformSDK = {
    init: function (handlers) {
      pauseCb = handlers && handlers.onPause ? handlers.onPause : null;
      resumeCb = handlers && handlers.onResume ? handlers.onResume : null;
      var localData = readLocal();

      var declared = getMetaPlatform();
      platformId = declared === 'auto' ? detectAutoPlatform() : declared;

      if (platformId === 'yandex') return initYandex(localData);
      if (platformId === 'vk') return initVK(localData);
      if (platformId === 'ok') return initOK(localData);
      if (platformId === 'playgama') return initPlaygama(localData);
      if (platformId === 'telegram') return initTelegram(localData);

      return Promise.resolve({
        isLive: false,
        lang: (global.navigator && global.navigator.language) || 'ru',
        data: localData
      });
    },

    getPlatformId: function () {
      return platformId;
    },

    ready: function () {
      if (readyCalled) return;
      readyCalled = true;
      try {
        if (platformId === 'yandex' && ysdk && ysdk.features && ysdk.features.LoadingAPI) {
          ysdk.features.LoadingAPI.ready();
        } else if (platformId === 'playgama' && playgamaReady && global.bridge && global.bridge.platform) {
          global.bridge.platform.sendMessage('game_ready');
        }
      } catch (e) {}
    },

    gameplayStart: function () {
      if (gameplayActive) return;
      gameplayActive = true;
      try {
        if (platformId === 'yandex' && ysdk && ysdk.features && ysdk.features.GameplayAPI) {
          ysdk.features.GameplayAPI.start();
        } else if (platformId === 'playgama' && playgamaReady && global.bridge && global.bridge.platform) {
          global.bridge.platform.sendMessage('gameplay_started');
        }
      } catch (e) {}
    },

    gameplayStop: function () {
      if (!gameplayActive) return;
      gameplayActive = false;
      try {
        if (platformId === 'yandex' && ysdk && ysdk.features && ysdk.features.GameplayAPI) {
          ysdk.features.GameplayAPI.stop();
        } else if (platformId === 'playgama' && playgamaReady && global.bridge && global.bridge.platform) {
          global.bridge.platform.sendMessage('gameplay_stopped');
        }
      } catch (e) {}
    },

    saveProgress: function (data) {
      writeLocal(data);
      try {
        if (platformId === 'yandex' && yPlayer && typeof yPlayer.setData === 'function') {
          yPlayer.setData(data, true).catch(function () {});
        } else if (platformId === 'vk' && vkReady && global.vkBridge) {
          global.vkBridge.send('VKWebAppStorageSet', {
            key: STORAGE_KEY,
            value: JSON.stringify(data)
          }).catch(function () {});
        } else if (platformId === 'playgama' && playgamaReady && global.bridge && global.bridge.storage) {
          global.bridge.storage.set(STORAGE_KEY, JSON.stringify(data)).catch(function () {});
        } else if (platformId === 'telegram' && tgApp && tgApp.CloudStorage) {
          tgApp.CloudStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        }
      } catch (e) {}
    },

    submitLeaderboardScore: function (score) {
      if (!score || score <= 0) return;
      try {
        if (platformId === 'yandex' && ysdk && typeof ysdk.getLeaderboards === 'function') {
          ysdk.getLeaderboards().then(function (lb) {
            if (lb && typeof lb.setLeaderboardScore === 'function') {
              lb.setLeaderboardScore('cosmic', Math.floor(score));
            }
          }).catch(function () {});
        }
      } catch (e) {}
    },

    showFullscreenAdv: function (onDone) {
      if (noAdsPurchased) {
        if (onDone) onDone();
        return;
      }
      var isDebug = !!(getQueryParam('debug-mode') || getQueryParam('test_ads'));
      var now = Date.now();
      if (!isDebug && ((now - bootAt) < FIRST_SESSION_GRACE_MS || (lastInterstitialAt > 0 && (now - lastInterstitialAt) < INTERSTITIAL_COOLDOWN_MS))) {
        if (onDone) onDone();
        return;
      }
      lastInterstitialAt = now;

      var finished = false;
      function finish() {
        if (finished) return;
        finished = true;
        if (resumeCb) resumeCb();
        if (onDone) onDone();
      }

      if (platformId === 'yandex' && ysdk && ysdk.adv && typeof ysdk.adv.showFullscreenAdv === 'function') {
        try {
          ysdk.adv.showFullscreenAdv({
            callbacks: {
              onOpen: function () { if (pauseCb) pauseCb(); },
              onClose: finish,
              onError: finish
            }
          });
        } catch (e) { finish(); }
        return;
      }

      if (platformId === 'vk' && vkReady && global.vkBridge) {
        if (pauseCb) pauseCb();
        global.vkBridge.send('VKWebAppShowNativeAds', { ad_format: 'interstitial' })
          .then(function () { checkVkAdsAvailability(); finish(); })
          .catch(function () { finish(); });
        return;
      }

      if (platformId === 'ok' && okReady && global.FAPI && global.FAPI.UI) {
        if (pauseCb) pauseCb();
        okAdCallback = function () { finish(); };
        try {
          global.FAPI.UI.showAd();
        } catch (e) {
          okAdCallback = null;
          finish();
        }
        return;
      }

      if (platformId === 'playgama' && playgamaReady && global.bridge && global.bridge.advertisement) {
        pgInterstitialCb = finish;
        try {
          global.bridge.advertisement.showInterstitial().catch(finish);
        } catch (e) { finish(); }
        return;
      }

      if (onDone) onDone();
    },

    showRewardedVideo: function (opts) {
      var o = opts || {};
      var rewarded = false;
      var closed = false;
      function handleClose() {
        if (closed) return;
        closed = true;
        if (resumeCb) resumeCb();
        if (o.onClose) o.onClose(rewarded);
      }

      if (platformId === 'yandex' && ysdk && ysdk.adv && typeof ysdk.adv.showRewardedVideo === 'function') {
        try {
          ysdk.adv.showRewardedVideo({
            callbacks: {
              onOpen: function () { if (pauseCb) pauseCb(); },
              onRewarded: function () {
                rewarded = true;
                if (o.onRewarded) o.onRewarded();
              },
              onClose: handleClose,
              onError: handleClose
            }
          });
        } catch (e) { handleClose(); }
        return;
      }

      if (platformId === 'vk' && vkReady && global.vkBridge) {
        if (pauseCb) pauseCb();
        global.vkBridge.send('VKWebAppShowNativeAds', { ad_format: 'reward' })
          .then(function (data) {
            if (data && data.result) {
              rewarded = true;
              if (o.onRewarded) o.onRewarded();
            }
            checkVkAdsAvailability();
            handleClose();
          })
          .catch(function () { handleClose(); });
        return;
      }

      if (platformId === 'ok' && okReady && global.FAPI && global.FAPI.UI) {
        if (pauseCb) pauseCb();
        okAdCallback = function (ok) {
          if (ok) {
            rewarded = true;
            if (o.onRewarded) o.onRewarded();
          }
          handleClose();
        };
        try {
          global.FAPI.UI.showLoadedAd();
        } catch (e) {
          okAdCallback = null;
          handleClose();
        }
        return;
      }

      if (platformId === 'playgama' && playgamaReady && global.bridge && global.bridge.advertisement) {
        pgRewardCb = {
          onRewarded: function () {
            rewarded = true;
            if (o.onRewarded) o.onRewarded();
          },
          onClose: function () { handleClose(); }
        };
        try {
          global.bridge.advertisement.showRewarded().catch(handleClose);
        } catch (e) { handleClose(); }
        return;
      }

      if (platformId === 'telegram' && global.Adsgram && global.ADSGRAM_BLOCK_ID) {
        try {
          if (pauseCb) pauseCb();
          var ctrl = global.Adsgram.init({ blockId: String(global.ADSGRAM_BLOCK_ID) });
          ctrl.show().then(function () {
            rewarded = true;
            if (o.onRewarded) o.onRewarded();
            handleClose();
          }).catch(function () {
            handleClose();
          });
          return;
        } catch (e) {}
      }

      // Offline / itch.io / Web / Telegram without Adsgram fallback
      global.setTimeout(function () {
        rewarded = true;
        if (o.onRewarded) o.onRewarded();
        handleClose();
      }, 350);
    },

    showBannerAdv: function () {
      if (noAdsPurchased) return;
      try {
        if (platformId === 'yandex' && ysdk && ysdk.adv && typeof ysdk.adv.showBannerAdv === 'function') {
          if (typeof ysdk.adv.getBannerAdvStatus === 'function') {
            ysdk.adv.getBannerAdvStatus().then(function (res) {
              if (res && !res.stickyAdvIsShowing && !res.reason) {
                ysdk.adv.showBannerAdv().catch(function () {});
              }
            }).catch(function () {});
          } else {
            ysdk.adv.showBannerAdv().catch(function () {});
          }
        } else if (platformId === 'vk' && vkReady && global.vkBridge) {
          global.vkBridge.send('VKWebAppShowBannerAd', { banner_location: 'bottom' }).catch(function () {});
        } else if (platformId === 'playgama' && playgamaReady && global.bridge && global.bridge.advertisement) {
          global.bridge.advertisement.showBanner().catch(function () {});
        }
      } catch (e) {}
    },

    hideBannerAdv: function () {
      try {
        if (platformId === 'yandex' && ysdk && ysdk.adv && typeof ysdk.adv.hideBannerAdv === 'function') {
          ysdk.adv.hideBannerAdv().catch(function () {});
        } else if (platformId === 'vk' && vkReady && global.vkBridge) {
          global.vkBridge.send('VKWebAppHideBannerAd').catch(function () {});
        } else if (platformId === 'playgama' && playgamaReady && global.bridge && global.bridge.advertisement) {
          global.bridge.advertisement.hideBanner().catch(function () {});
        }
      } catch (e) {}
    },

    hasNoAds: function () {
      return !!noAdsPurchased;
    },

    setNoAds: function (val) {
      noAdsPurchased = !!val;
      if (noAdsPurchased) SM.PlatformSDK.hideBannerAdv();
    },

    requestReview: function (cb) {
      if (reviewPrompted) {
        if (cb) cb(false);
        return;
      }
      try {
        if (platformId === 'yandex' && ysdk && ysdk.feedback && typeof ysdk.feedback.canReview === 'function') {
          ysdk.feedback.canReview().then(function (res) {
            if (res && res.value) {
              reviewPrompted = true;
              ysdk.feedback.requestReview().then(function (out) {
                if (cb) cb(!!(out && out.feedbackSent));
              }).catch(function () { if (cb) cb(false); });
            } else {
              if (cb) cb(false);
            }
          }).catch(function () { if (cb) cb(false); });
          return;
        }
        if (platformId === 'playgama' && playgamaReady && global.bridge && global.bridge.rate && typeof global.bridge.rate.rate === 'function') {
          reviewPrompted = true;
          global.bridge.rate.rate().then(function () {
            if (cb) cb(true);
          }).catch(function () { if (cb) cb(false); });
          return;
        }
      } catch (e) {}
      if (cb) cb(false);
    },

    purchaseItem: function (itemId, opts) {
      var o = opts || {};
      function succeed(payload) {
        if (itemId === 'no_ads' || o.grantsNoAds) {
          SM.PlatformSDK.setNoAds(true);
        }
        if (o.onSuccess) o.onSuccess(payload || { itemId: itemId });
      }
      function fail(err) {
        if (o.onError) o.onError(err);
      }

      if (platformId === 'yandex' && ysdk && typeof ysdk.getPayments === 'function') {
        ysdk.getPayments({ signed: true }).then(function (payments) {
          return payments.purchase({ id: itemId });
        }).then(succeed).catch(fail);
        return;
      }
      if (platformId === 'vk' && vkReady && global.vkBridge) {
        global.vkBridge.send('VKWebAppShowOrderBox', { type: 'item', item: itemId })
          .then(function (res) {
            if (res && res.success) succeed(res);
            else fail(res);
          }).catch(fail);
        return;
      }
      if (platformId === 'playgama' && playgamaReady && global.bridge && global.bridge.payments) {
        global.bridge.payments.purchase({ id: itemId }).then(succeed).catch(fail);
        return;
      }
      if (platformId === 'telegram' && tgApp && typeof tgApp.openInvoice === 'function' && o.invoiceUrl) {
        tgApp.openInvoice(o.invoiceUrl, function (status) {
          if (status === 'paid') succeed({ status: status });
          else fail({ status: status });
        });
        return;
      }
      if (isLocalEnvironment()) {
        succeed({ demo: true, itemId: itemId });
      } else {
        fail(new Error('Payments not configured on this platform'));
      }
    },

    isLiveSDK: function () {
      return isLive;
    }
  };

  // Backwards-compatible alias for main.js
  SM.YandexSDK = SM.PlatformSDK;
})(window);
