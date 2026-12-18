(function (global) {
  'use strict';

  var SM = (global.SpaceMerge = global.SpaceMerge || {});

  var state = {
    mode: 'menu', // 'menu' | 'playing' | 'paused' | 'gameover'
    score: 0,
    bestScore: 0,
    discovered: [0, 1, 2, 3, 4],
    currentTier: 0,
    nextTier: 1,
    aimX: 190,
    aimTargetX: 190,
    canDrop: true,
    dropCooldown: 0,
    comboCount: 0,
    comboTimer: 0,
    boosters: { shake: 2, zap: 1, evolve: 1 },
    bankedBoosters: { shake: 0, zap: 0, evolve: 0 },
    boosterMode: null, // null | 'zap' | 'evolve'
    secondChanceUsed: false,
    time: 0,
    keysDown: { left: false, right: false },
    pointerActive: false,
    atlasSelectedTier: 0,
    atlasPausedGame: false,
    dailyStreak: 0,
    lastDailyClaim: '',
    unlockedSkins: ['classic'],
    activeSkin: 'classic',
    totalQuestsCompleted: 0,
    sessionQuests: [],
    systemPaused: false
  };

  var DAILY_REWARDS = [
    { day: 1, key: 'dailyRewardShake', boosters: { shake: 1 } },
    { day: 2, key: 'dailyRewardZap', boosters: { zap: 1 } },
    { day: 3, key: 'dailyRewardEvolve', boosters: { evolve: 1 } },
    { day: 4, key: 'dailyRewardMix', boosters: { shake: 2 } },
    { day: 5, key: 'dailyRewardZap', boosters: { zap: 1 } },
    { day: 6, key: 'dailyRewardAll', boosters: { shake: 1, zap: 1, evolve: 1 } },
    { day: 7, key: 'dailyRewardSuper', boosters: { shake: 2, zap: 2, evolve: 2 } }
  ];

  var SESSION_QUEST_DEFS = [
    { id: 'q_combo', key: 'questCombo', target: 2, reward: 'shake', iconTier: 2 },
    { id: 'q_score', key: 'questScore', target: 300, reward: 'zap', iconTier: 4 },
    { id: 'q_venus', key: 'questVenus', target: 1, reward: 'evolve', iconTier: 5 }
  ];

  var SKIN_DEFS = [
    {
      id: 'classic',
      nameKey: 'skinClassic',
      condKey: 'skinCondDefault',
      swatch: 'radial-gradient(circle at 30% 30%, #38BDF8 0%, #0D1E3B 55%, #050C1A 100%)',
      accent: '#F6B93B'
    },
    {
      id: 'frost',
      nameKey: 'skinFrost',
      condKey: 'skinCondQuests',
      swatch: 'radial-gradient(circle at 30% 30%, #67E8F9 0%, #0B2C3F 55%, #030E18 100%)',
      accent: '#2DD4BF'
    },
    {
      id: 'solar',
      nameKey: 'skinSolar',
      condKey: 'skinCondEarth',
      swatch: 'radial-gradient(circle at 30% 30%, #FFD166 0%, #221B12 55%, #0A0908 100%)',
      accent: '#FF6B4A'
    }
  ];

  var dom = {};
  var physics = null;
  var renderer = null;
  var toastTimer = null;
  var lastFrameAt = 0;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function hasDiscovered(tier) {
    return state.discovered.indexOf(tier) !== -1;
  }

  function markDiscovered(tier) {
    if (!hasDiscovered(tier)) {
      state.discovered.push(tier);
      state.discovered.sort(function (a, b) { return a - b; });
      return true;
    }
    return false;
  }

  function getMaxDiscoveredTier() {
    var m = 0;
    for (var i = 0; i < state.discovered.length; i++) {
      if (state.discovered[i] > m) m = state.discovered[i];
    }
    return m;
  }

  function persistProgress() {
    SM.YandexSDK.saveProgress({
      bestScore: state.bestScore,
      discoveredMaxTier: getMaxDiscoveredTier(),
      discoveredTiers: state.discovered.slice(),
      soundMuted: SM.Audio.isUserMuted(),
      noAds: SM.YandexSDK.hasNoAds(),
      dailyStreak: state.dailyStreak,
      lastDailyClaim: state.lastDailyClaim,
      unlockedSkins: state.unlockedSkins.slice(),
      activeSkin: state.activeSkin,
      totalQuestsCompleted: state.totalQuestsCompleted,
      bankedBoosters: {
        shake: state.bankedBoosters.shake || 0,
        zap: state.bankedBoosters.zap || 0,
        evolve: state.bankedBoosters.evolve || 0
      }
    });
  }

  function getLocalDateStr(offsetDays) {
    var d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1);
    if (m.length < 2) m = '0' + m;
    var day = String(d.getDate());
    if (day.length < 2) day = '0' + day;
    return y + '-' + m + '-' + day;
  }

  function canClaimDaily() {
    return state.lastDailyClaim !== getLocalDateStr(0);
  }

  function getEffectiveStreak() {
    if (!state.lastDailyClaim) return 0;
    var today = getLocalDateStr(0);
    var yesterday = getLocalDateStr(-1);
    if (state.lastDailyClaim === today || state.lastDailyClaim === yesterday) {
      return state.dailyStreak || 0;
    }
    return 0;
  }

  function initSessionQuests() {
    state.sessionQuests = [];
    for (var i = 0; i < SESSION_QUEST_DEFS.length; i++) {
      var def = SESSION_QUEST_DEFS[i];
      state.sessionQuests.push({
        id: def.id,
        key: def.key,
        target: def.target,
        reward: def.reward,
        iconTier: def.iconTier,
        progress: 0,
        done: false
      });
    }
  }

  function applySkin(skinId) {
    if (state.unlockedSkins.indexOf(skinId) === -1) skinId = 'classic';
    state.activeSkin = skinId;
    document.body.setAttribute('data-skin', skinId);
    if (renderer) renderer.setSkin(skinId);
  }

  function unlockSkin(skinId, viaAd) {
    if (state.unlockedSkins.indexOf(skinId) !== -1) return false;
    state.unlockedSkins.push(skinId);
    applySkin(skinId);
    if (SM.Analytics) SM.Analytics.trackSkinUnlock(skinId, viaAd);
    persistProgress();
    var skinDef = null;
    for (var i = 0; i < SKIN_DEFS.length; i++) {
      if (SKIN_DEFS[i].id === skinId) { skinDef = SKIN_DEFS[i]; break; }
    }
    if (skinDef) {
      showToast(SM.I18N.t('skinUnlockedToast'), SM.I18N.t(skinDef.nameKey), skinId === 'solar' ? 10 : 7);
    }
    renderSkinsList();
    return true;
  }

  function checkAutoSkinUnlocks() {
    if (state.totalQuestsCompleted >= 2) {
      unlockSkin('frost', false);
    }
    if (hasDiscovered(6)) {
      unlockSkin('solar', false);
    }
  }

  function cacheDom() {
    dom.canvas = document.getElementById('game-canvas');
    dom.nextCanvas = document.getElementById('next-canvas');
    dom.nextName = document.getElementById('next-name');
    dom.scoreValue = document.getElementById('score-value');
    dom.bestValue = document.getElementById('best-value');
    dom.startOverlay = document.getElementById('start-overlay');
    dom.pauseOverlay = document.getElementById('pause-overlay');
    dom.gameoverOverlay = document.getElementById('gameover-overlay');
    dom.atlasOverlay = document.getElementById('atlas-overlay');
    dom.finalScore = document.getElementById('final-score');
    dom.finalBest = document.getElementById('final-best');
    dom.newRecordPill = document.getElementById('new-record-pill');
    dom.dangerBanner = document.getElementById('danger-banner');
    dom.discoveryToast = document.getElementById('discovery-toast');
    dom.toastPlanetCanvas = document.getElementById('toast-planet-canvas');
    dom.toastKicker = document.getElementById('toast-kicker');
    dom.toastTitle = document.getElementById('toast-title');
    dom.boosterPrompt = document.getElementById('booster-prompt');
    dom.boosterPromptText = document.getElementById('booster-prompt-text');
    dom.evolutionList = document.getElementById('evolution-list');
    dom.discoveryProgress = document.getElementById('discovery-progress');
    dom.atlasGrid = document.getElementById('atlas-grid');
    dom.atlasDetailCanvas = document.getElementById('atlas-detail-canvas');
    dom.atlasDetailName = document.getElementById('atlas-detail-name');
    dom.atlasDetailFact = document.getElementById('atlas-detail-fact');
    dom.dailyOverlay = document.getElementById('daily-overlay');
    dom.dailyGrid = document.getElementById('daily-grid');
    dom.btnClaimDaily = document.getElementById('btn-claim-daily');
    dom.btnClaimDailyLabel = document.getElementById('btn-claim-daily-label');
    dom.dailyDot = document.getElementById('daily-dot');
    dom.skinsOverlay = document.getElementById('skins-overlay');
    dom.skinsList = document.getElementById('skins-list');
    dom.questsList = document.getElementById('quests-list');
    dom.questsProgress = document.getElementById('quests-progress');
    dom.mobileQuestLabel = document.getElementById('mobile-quest-label');
    dom.mobileQuestVal = document.getElementById('mobile-quest-val');
    dom.mobileQuestCount = document.getElementById('mobile-quest-count');
    dom.iconSound = document.getElementById('icon-sound');
    dom.langLabel = document.getElementById('lang-label');
    dom.btnPause = document.getElementById('btn-pause');
    dom.btnSecondChance = document.getElementById('btn-second-chance');

    dom.boosterBtns = {
      shake: document.getElementById('booster-shake'),
      zap: document.getElementById('booster-zap'),
      evolve: document.getElementById('booster-evolve')
    };
    dom.badges = {
      shake: document.getElementById('badge-shake'),
      zap: document.getElementById('badge-zap'),
      evolve: document.getElementById('badge-evolve')
    };
  }

  function applyTranslations() {
    var nodes = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute('data-i18n');
      nodes[i].textContent = SM.I18N.t(key);
    }
    document.title = SM.I18N.t('title');
    document.documentElement.lang = SM.I18N.getLang();
    dom.langLabel.textContent = SM.I18N.t('langCode');
    updateNextUI();
    renderEvolutionLadder();
    renderAtlasGrid();
    updateAtlasDetail(state.atlasSelectedTier);
    renderQuestsUI();
    renderDailyGrid();
    renderSkinsList();
    updateSoundUI();
  }

  function updateScoreUI() {
    dom.scoreValue.textContent = state.score;
    dom.bestValue.textContent = state.bestScore;
  }

  function updateNextUI() {
    dom.nextName.textContent = SM.I18N.planetName(state.nextTier);
    SM.renderPlanetIcon(dom.nextCanvas, state.nextTier, { size: 52 });
  }

  function updateSoundUI() {
    var muted = SM.Audio.isUserMuted();
    var useEl = dom.iconSound.querySelector('use');
    if (useEl) {
      useEl.setAttribute('href', muted ? '#ico-sound-off' : '#ico-sound-on');
    }
    var btn = document.getElementById('btn-sound');
    if (btn) {
      btn.setAttribute('aria-label', SM.I18N.t(muted ? 'soundOff' : 'soundOn'));
    }
  }

  function updateBoosterUI() {
    var keys = ['shake', 'zap', 'evolve'];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var count = state.boosters[k];
      var badge = dom.badges[k];
      var btn = dom.boosterBtns[k];
      if (count > 0) {
        badge.textContent = count;
        badge.classList.remove('is-refill');
      } else {
        badge.textContent = '+';
        badge.classList.add('is-refill');
      }
      if (state.boosterMode === k) {
        btn.classList.add('is-active');
      } else {
        btn.classList.remove('is-active');
      }
    }

    if (state.boosterMode) {
      dom.boosterPrompt.classList.remove('hidden');
      dom.boosterPromptText.textContent = SM.I18N.t(state.boosterMode === 'zap' ? 'tapPlanetZap' : 'tapPlanetEvolve');
    } else {
      dom.boosterPrompt.classList.add('hidden');
    }
  }

  function renderEvolutionLadder() {
    var tiers = SM.PLANETS.TIERS;
    dom.evolutionList.innerHTML = '';
    for (var i = 0; i < tiers.length; i++) {
      (function (tier) {
        var unlocked = hasDiscovered(tier);
        var li = document.createElement('li');
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'evo-row' + (unlocked ? '' : ' is-locked');

        var c = document.createElement('canvas');
        c.className = 'evo-mini-canvas';
        SM.renderPlanetIcon(c, tier, { size: 32, locked: !unlocked });

        var name = document.createElement('span');
        name.className = 'evo-name';
        name.textContent = unlocked ? SM.I18N.planetName(tier) : SM.I18N.t('unknownPlanet');

        var pts = document.createElement('span');
        pts.className = 'evo-pts';
        pts.textContent = unlocked ? ('+' + tiers[tier].points) : '—';

        btn.appendChild(c);
        btn.appendChild(name);
        btn.appendChild(pts);
        btn.addEventListener('click', function () {
          openAtlas(tier);
        });
        li.appendChild(btn);
        dom.evolutionList.appendChild(li);
      })(i);
    }
    dom.discoveryProgress.textContent = state.discovered.length + '/' + tiers.length;
  }

  function renderAtlasGrid() {
    var tiers = SM.PLANETS.TIERS;
    dom.atlasGrid.innerHTML = '';
    for (var i = 0; i < tiers.length; i++) {
      (function (tier) {
        var unlocked = hasDiscovered(tier);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'atlas-cell' + (state.atlasSelectedTier === tier ? ' is-selected' : '');

        var c = document.createElement('canvas');
        SM.renderPlanetIcon(c, tier, { size: 42, locked: !unlocked });

        var lbl = document.createElement('span');
        lbl.textContent = unlocked ? SM.I18N.planetName(tier) : '?';

        btn.appendChild(c);
        btn.appendChild(lbl);
        btn.addEventListener('click', function () {
          state.atlasSelectedTier = tier;
          renderAtlasGrid();
          updateAtlasDetail(tier);
        });
        dom.atlasGrid.appendChild(btn);
      })(i);
    }
  }

  function updateAtlasDetail(tier) {
    var unlocked = hasDiscovered(tier);
    SM.renderPlanetIcon(dom.atlasDetailCanvas, tier, { size: 52, locked: !unlocked });
    dom.atlasDetailName.textContent = unlocked ? SM.I18N.planetName(tier) : SM.I18N.t('unknownPlanet');
    dom.atlasDetailFact.textContent = unlocked ? SM.I18N.planetFact(tier) : SM.I18N.t('unknownFact');
  }

  function renderQuestsUI() {
    if (!dom.questsList) return;
    if (!state.sessionQuests || state.sessionQuests.length === 0) {
      initSessionQuests();
    }
    dom.questsList.innerHTML = '';
    var doneCount = 0;
    var activeQuest = null;
    for (var i = 0; i < state.sessionQuests.length; i++) {
      var q = state.sessionQuests[i];
      if (q.done) doneCount += 1;
      else if (!activeQuest) activeQuest = q;

      var pct = Math.min(100, Math.round((q.progress / q.target) * 100));
      var li = document.createElement('li');
      li.className = 'quest-row' + (q.done ? ' is-done' : '');
      li.innerHTML =
        '<div class="quest-top">' +
          '<span class="quest-name">' + SM.I18N.t(q.key) + '</span>' +
          '<span class="quest-reward-tag">' + (q.done ? '✓ ' : (q.progress + '/' + q.target + ' · ')) + '+1</span>' +
        '</div>' +
        '<div class="quest-bar-track"><div class="quest-bar-fill" style="width:' + pct + '%"></div></div>';
      dom.questsList.appendChild(li);
    }

    if (dom.questsProgress) {
      dom.questsProgress.textContent = doneCount + '/' + state.sessionQuests.length;
    }
    if (dom.mobileQuestLabel && dom.mobileQuestVal && dom.mobileQuestCount) {
      if (activeQuest) {
        dom.mobileQuestLabel.textContent = SM.I18N.t(activeQuest.key);
        dom.mobileQuestVal.textContent = activeQuest.progress + '/' + activeQuest.target;
      } else {
        dom.mobileQuestLabel.textContent = SM.I18N.t('questsAllDone');
        dom.mobileQuestVal.textContent = '3/3';
      }
      dom.mobileQuestCount.textContent = doneCount + '/' + state.sessionQuests.length;
    }
  }

  function evaluateSessionQuests(mergedTier) {
    if (!state.sessionQuests || state.sessionQuests.length === 0) return;
    var changed = false;
    var anyCompletedNow = false;

    for (var i = 0; i < state.sessionQuests.length; i++) {
      var q = state.sessionQuests[i];
      if (q.done) continue;
      var nextVal = q.progress;
      if (q.id === 'q_combo') {
        nextVal = Math.min(q.target, Math.max(q.progress, state.comboCount));
      } else if (q.id === 'q_score') {
        nextVal = Math.min(q.target, state.score);
      } else if (q.id === 'q_venus') {
        if (typeof mergedTier === 'number' && mergedTier >= 5) {
          nextVal = 1;
        }
      }

      if (nextVal !== q.progress) {
        q.progress = nextVal;
        changed = true;
      }

      if (q.progress >= q.target) {
        q.done = true;
        changed = true;
        anyCompletedNow = true;
        state.boosters[q.reward] = (state.boosters[q.reward] || 0) + 1;
        state.totalQuestsCompleted += 1;
        SM.Audio.playDiscovery();
        showToast(SM.I18N.t('questDoneToast'), SM.I18N.t(q.key), q.iconTier);
        if (SM.Analytics) SM.Analytics.trackQuestComplete(q.id);
      }
    }

    if (anyCompletedNow) {
      updateBoosterUI();
      checkAutoSkinUnlocks();
      persistProgress();
    }
    if (changed) {
      renderQuestsUI();
    }
  }

  function renderDailyGrid() {
    if (!dom.dailyGrid) return;
    var claimable = canClaimDaily();
    var effStreak = getEffectiveStreak();
    var claimedDays = claimable ? effStreak % 7 : ((effStreak - 1) % 7) + 1;
    var currentIdx = claimable ? (effStreak % 7) : -1;

    if (dom.dailyDot) {
      dom.dailyDot.classList.toggle('hidden', !claimable);
    }
    if (dom.btnClaimDaily && dom.btnClaimDailyLabel) {
      dom.btnClaimDaily.disabled = !claimable;
      dom.btnClaimDailyLabel.textContent = SM.I18N.t(claimable ? 'dailyClaim' : 'dailyClaimed');
    }

    dom.dailyGrid.innerHTML = '';
    for (var i = 0; i < DAILY_REWARDS.length; i++) {
      var item = DAILY_REWARDS[i];
      var isClaimed = i < claimedDays;
      var isCurrent = i === currentIdx;
      var cell = document.createElement('div');
      cell.className = 'daily-day' + (isClaimed ? ' is-claimed' : isCurrent ? ' is-current' : ' is-locked');
      cell.innerHTML =
        '<span class="daily-day-num">' + SM.I18N.t('dailyDay') + ' ' + item.day + '</span>' +
        '<strong class="daily-day-reward">' + SM.I18N.t(item.key) + '</strong>';
      dom.dailyGrid.appendChild(cell);
    }
  }

  function claimDailyGift() {
    if (!canClaimDaily()) return;
    var effStreak = getEffectiveStreak();
    var dayIdx = effStreak % 7;
    var rewardDef = DAILY_REWARDS[dayIdx];
    var nextStreak = (effStreak % 7) + 1;

    state.dailyStreak = nextStreak;
    state.lastDailyClaim = getLocalDateStr(0);

    for (var k in rewardDef.boosters) {
      if (Object.prototype.hasOwnProperty.call(rewardDef.boosters, k)) {
        var amt = rewardDef.boosters[k];
        if (state.mode === 'playing' || state.mode === 'paused') {
          state.boosters[k] = (state.boosters[k] || 0) + amt;
        } else {
          state.bankedBoosters[k] = (state.bankedBoosters[k] || 0) + amt;
        }
      }
    }

    SM.Audio.playDiscovery();
    showToast(SM.I18N.t('dailyTitle'), SM.I18N.t(rewardDef.key), 10);
    if (SM.Analytics) SM.Analytics.trackDailyClaim(rewardDef.day);
    persistProgress();
    updateBoosterUI();
    renderDailyGrid();
  }

  function renderSkinsList() {
    if (!dom.skinsList) return;
    dom.skinsList.innerHTML = '';
    for (var i = 0; i < SKIN_DEFS.length; i++) {
      (function (sDef) {
        var unlocked = state.unlockedSkins.indexOf(sDef.id) !== -1;
        var active = state.activeSkin === sDef.id;
        var row = document.createElement('div');
        row.className = 'skin-row' + (active ? ' is-selected' : '');

        var swatch = document.createElement('div');
        swatch.className = 'skin-swatch';
        swatch.style.background = sDef.swatch;
        swatch.innerHTML = '<span class="skin-swatch-dot" style="background:' + sDef.accent + '"></span>';

        var copy = document.createElement('div');
        copy.className = 'skin-copy';
        copy.innerHTML = '<strong>' + SM.I18N.t(sDef.nameKey) + '</strong><span>' + SM.I18N.t(sDef.condKey) + '</span>';

        var btn = document.createElement('button');
        btn.type = 'button';
        if (active) {
          btn.className = 'btn-skin-action is-active';
          btn.textContent = SM.I18N.t('skinActive');
          btn.disabled = true;
        } else if (unlocked) {
          btn.className = 'btn-skin-action';
          btn.textContent = SM.I18N.t('skinSelect');
          btn.addEventListener('click', function () {
            SM.Audio.unlock();
            applySkin(sDef.id);
            persistProgress();
            renderSkinsList();
          });
        } else {
          btn.className = 'btn-skin-action is-ad';
          btn.innerHTML = '<svg class="icon icon-xs" aria-hidden="true"><use href="#ico-video"></use></svg><span>' + SM.I18N.t('skinUnlockAd') + '</span>';
          btn.addEventListener('click', function () {
            SM.Audio.unlock();
            SM.YandexSDK.showRewardedVideo({
              onRewarded: function () {
                unlockSkin(sDef.id, true);
                if (SM.Analytics) SM.Analytics.trackRewarded('skin_' + sDef.id);
              }
            });
          });
        }

        row.appendChild(swatch);
        row.appendChild(copy);
        row.appendChild(btn);
        dom.skinsList.appendChild(row);
      })(SKIN_DEFS[i]);
    }
  }

  function openDailyModal() {
    renderDailyGrid();
    dom.dailyOverlay.classList.remove('hidden');
  }

  function closeDailyModal() {
    dom.dailyOverlay.classList.add('hidden');
  }

  function openSkinsModal() {
    renderSkinsList();
    dom.skinsOverlay.classList.remove('hidden');
  }

  function closeSkinsModal() {
    dom.skinsOverlay.classList.add('hidden');
  }

  function updatePauseButtonState() {
    if (!dom.btnPause) return;
    dom.btnPause.disabled = state.mode !== 'playing' && state.mode !== 'paused';
  }

  function openPause() {
    if (state.mode !== 'playing') return;
    state.mode = 'paused';
    state.boosterMode = null;
    state.pointerActive = false;
    state.keysDown.left = false;
    state.keysDown.right = false;
    updateBoosterUI();
    updatePauseButtonState();
    dom.pauseOverlay.classList.remove('hidden');
    SM.YandexSDK.gameplayStop();
  }

  function closePause() {
    if (state.mode !== 'paused') return;
    state.mode = 'playing';
    dom.pauseOverlay.classList.add('hidden');
    lastFrameAt = performance.now();
    updatePauseButtonState();
    SM.YandexSDK.gameplayStart();
  }

  function returnToMenu() {
    state.mode = 'menu';
    state.boosterMode = null;
    state.pointerActive = false;
    state.keysDown.left = false;
    state.keysDown.right = false;
    dom.pauseOverlay.classList.add('hidden');
    dom.gameoverOverlay.classList.add('hidden');
    dom.atlasOverlay.classList.add('hidden');
    dom.dailyOverlay.classList.add('hidden');
    dom.skinsOverlay.classList.add('hidden');
    dom.dangerBanner.classList.add('hidden');
    dom.startOverlay.classList.remove('hidden');
    updateBoosterUI();
    updatePauseButtonState();
    SM.YandexSDK.gameplayStop();
  }

  function openAtlas(tier) {
    if (state.mode === 'playing') {
      state.atlasPausedGame = true;
      state.mode = 'paused';
      SM.YandexSDK.gameplayStop();
    }
    state.atlasSelectedTier = typeof tier === 'number' ? tier : getMaxDiscoveredTier();
    renderAtlasGrid();
    updateAtlasDetail(state.atlasSelectedTier);
    dom.atlasOverlay.classList.remove('hidden');
    if (SM.Analytics) SM.Analytics.trackAtlasOpen();
  }

  function closeAtlas() {
    dom.atlasOverlay.classList.add('hidden');
    if (state.atlasPausedGame) {
      state.atlasPausedGame = false;
      if (dom.pauseOverlay.classList.contains('hidden')) {
        state.mode = 'playing';
        lastFrameAt = performance.now();
        SM.YandexSDK.gameplayStart();
      }
    }
  }

  function showToast(kicker, title, tierForIcon) {
    dom.toastKicker.textContent = kicker;
    dom.toastTitle.textContent = title;
    SM.renderPlanetIcon(dom.toastPlanetCanvas, tierForIcon, { size: 40 });
    dom.discoveryToast.classList.remove('hidden');
    if (toastTimer) global.clearTimeout(toastTimer);
    toastTimer = global.setTimeout(function () {
      dom.discoveryToast.classList.add('hidden');
    }, 2600);
  }

  function startNewRun() {
    physics.reset();
    renderer.particles = [];
    renderer.rings = [];
    renderer.floatingTexts = [];
    state.score = 0;
    state.comboCount = 0;
    state.comboTimer = 0;
    state.boosterMode = null;
    state.boosters = {
      shake: 2 + (state.bankedBoosters.shake || 0),
      zap: 1 + (state.bankedBoosters.zap || 0),
      evolve: 1 + (state.bankedBoosters.evolve || 0)
    };
    state.bankedBoosters = { shake: 0, zap: 0, evolve: 0 };
    initSessionQuests();
    state.secondChanceUsed = false;
    state.currentTier = SM.PLANETS.pickSpawnTier(0);
    state.nextTier = SM.PLANETS.pickSpawnTier(0);
    var r = SM.PLANETS.get(state.currentTier).r;
    state.aimX = clamp(SM.PhysicsConstants.JAR_W / 2, r, SM.PhysicsConstants.JAR_W - r);
    state.aimTargetX = state.aimX;
    state.canDrop = true;
    state.dropCooldown = 0;
    state.mode = 'playing';

    dom.startOverlay.classList.add('hidden');
    dom.pauseOverlay.classList.add('hidden');
    dom.gameoverOverlay.classList.add('hidden');
    dom.dangerBanner.classList.add('hidden');
    dom.atlasOverlay.classList.add('hidden');
    dom.dailyOverlay.classList.add('hidden');
    dom.skinsOverlay.classList.add('hidden');
    state.atlasPausedGame = false;

    updateScoreUI();
    updateNextUI();
    updateBoosterUI();
    renderQuestsUI();
    updatePauseButtonState();
    persistProgress();
    SM.YandexSDK.gameplayStart();
    if (SM.Analytics) SM.Analytics.trackGameStart();
  }

  function triggerGameOver() {
    if (state.mode === 'gameover') return;
    state.mode = 'gameover';
    state.boosterMode = null;
    updateBoosterUI();
    SM.YandexSDK.gameplayStop();
    SM.Audio.playGameOver();

    var isNewRecord = state.score > 0 && state.score >= state.bestScore;
    dom.finalScore.textContent = state.score;
    dom.finalBest.textContent = state.bestScore;
    if (isNewRecord) {
      dom.newRecordPill.classList.remove('hidden');
      SM.YandexSDK.submitLeaderboardScore(state.bestScore);
    } else {
      dom.newRecordPill.classList.add('hidden');
    }

    if (state.secondChanceUsed || physics.bodies.length === 0) {
      dom.btnSecondChance.classList.add('hidden');
    } else {
      dom.btnSecondChance.classList.remove('hidden');
    }

    dom.dangerBanner.classList.add('hidden');
    dom.gameoverOverlay.classList.remove('hidden');
    updatePauseButtonState();
    persistProgress();
    if (SM.Analytics) {
      SM.Analytics.trackGameOver({ score: state.score, maxTier: getMaxDiscoveredTier() });
    }
  }

  function addScore(points) {
    state.score += points;
    if (state.score > state.bestScore) {
      state.bestScore = state.score;
    }
    updateScoreUI();
  }

  function handleMerge(newBody, newTier) {
    state.comboTimer = 1.4;
    state.comboCount += 1;

    var def = SM.PLANETS.get(newTier);
    var mult = state.comboCount > 1 ? Math.min(3, 1 + (state.comboCount - 1) * 0.25) : 1;
    var pts = Math.round(def.points * mult);
    addScore(pts);

    SM.Audio.playMerge(newTier, state.comboCount);
    if (SM.Analytics) SM.Analytics.trackMerge(newTier);
    renderer.spawnBurst(newBody.x, newBody.y, def.colorLight, 14 + newTier * 2, 0.8 + newTier * 0.08);
    renderer.spawnFloatingText(newBody.x, newBody.y - def.r * 0.5, '+' + pts, '#FFD166', 1 + Math.min(0.4, newTier * 0.04));

    if (state.comboCount >= 2) {
      renderer.spawnFloatingText(
        newBody.x,
        newBody.y - def.r - 16,
        SM.I18N.t('comboPrefix') + state.comboCount + '!',
        '#2DD4BF',
        1.15
      );
    }

    if (newTier >= 6) {
      renderer.triggerShake(4 + (newTier - 6) * 1.5, 0.24);
    }

    if (markDiscovered(newTier)) {
      SM.Audio.playDiscovery();
      if (SM.Analytics) SM.Analytics.trackDiscovery(newTier);
      renderEvolutionLadder();
      renderAtlasGrid();
      showToast(SM.I18N.t('discoveryTitle'), SM.I18N.planetName(newTier), newTier);
      checkAutoSkinUnlocks();
    }

    evaluateSessionQuests(newTier);
    persistProgress();
  }

  function handleSupernova(x, y) {
    addScore(SM.PLANETS.SUPERNOVA_BONUS);
    SM.Audio.playSupernova();
    if (SM.Analytics) SM.Analytics.trackSupernova();
    renderer.triggerShake(9, 0.45);
    renderer.spawnBurst(x, y, '#FFD166', 36, 1.7);
    renderer.spawnFloatingText(x, y, SM.I18N.t('supernovaTitle'), '#FFD166', 1.4);
    showToast(SM.I18N.t('supernovaTitle'), SM.I18N.t('supernovaDesc'), SM.PLANETS.MAX_TIER);
    persistProgress();
    SM.YandexSDK.requestReview(function (shown) {
      if (shown && SM.Analytics) SM.Analytics.trackCsiReviewPrompt();
    });
  }

  function dropCurrentPlanet() {
    if (state.mode !== 'playing' || !state.canDrop || state.boosterMode) return;
    var def = SM.PLANETS.get(state.currentTier);
    var dropX = clamp(state.aimX, def.r, SM.PhysicsConstants.JAR_W - def.r);

    physics.spawnBody(state.currentTier, dropX, SM.PhysicsConstants.SPAWN_Y, {
      vy: 40,
      scaleAnim: 0.92
    });
    SM.Audio.playDrop();
    if (SM.Analytics) SM.Analytics.trackDrop();

    state.currentTier = state.nextTier;
    state.nextTier = SM.PLANETS.pickSpawnTier(state.score);
    updateNextUI();

    var nextDef = SM.PLANETS.get(state.currentTier);
    state.aimX = clamp(state.aimX, nextDef.r, SM.PhysicsConstants.JAR_W - nextDef.r);
    state.aimTargetX = clamp(state.aimTargetX, nextDef.r, SM.PhysicsConstants.JAR_W - nextDef.r);

    state.canDrop = false;
    state.dropCooldown = 0.38;
  }

  function activateBooster(type) {
    if (state.mode !== 'playing') return;
    SM.Audio.unlock();

    if (state.boosters[type] <= 0) {
      // Refill via Rewarded Video
      SM.YandexSDK.showRewardedVideo({
        onRewarded: function () {
          state.boosters[type] += 1;
          updateBoosterUI();
          showToast(SM.I18N.t('rewardToast'), SM.I18N.t(type), type === 'evolve' ? 6 : type === 'zap' ? 4 : 2);
          if (SM.Analytics) SM.Analytics.trackRewarded('booster_' + type);
        }
      });
      return;
    }

    if (type === 'shake') {
      if (physics.bodies.length === 0) return;
      state.boosterMode = null;
      state.boosters.shake -= 1;
      physics.applyGravityShake();
      SM.Audio.playBooster('shake');
      if (SM.Analytics) SM.Analytics.trackBooster('shake', false);
      renderer.triggerShake(7, 0.35);
      updateBoosterUI();
      return;
    }

    // Toggle targeting mode for zap or evolve
    if (state.boosterMode === type) {
      state.boosterMode = null;
    } else {
      if (physics.bodies.length === 0) return;
      state.boosterMode = type;
    }
    updateBoosterUI();
  }

  function handleBoosterTap(jarX, jarY) {
    var body = physics.hitTest(jarX, jarY);
    if (!body) return;

    if (state.boosterMode === 'zap') {
      var def = SM.PLANETS.get(body.tier);
      physics.removeBodyById(body.id);
      state.boosters.zap -= 1;
      state.boosterMode = null;
      SM.Audio.playBooster('zap');
      if (SM.Analytics) SM.Analytics.trackBooster('zap', false);
      renderer.spawnBurst(body.x, body.y, def.colorLight, 20, 1.1);
      renderer.triggerShake(4, 0.18);
      updateBoosterUI();
    } else if (state.boosterMode === 'evolve') {
      if (body.tier >= SM.PLANETS.MAX_TIER) return;
      var res = physics.evolveBodyById(body.id);
      if (res && res.type === 'evolved') {
        state.boosters.evolve -= 1;
        state.boosterMode = null;
        SM.Audio.playBooster('evolve');
        if (SM.Analytics) SM.Analytics.trackBooster('evolve', false);
        var newDef = SM.PLANETS.get(res.tier);
        addScore(newDef.points);
        renderer.spawnBurst(res.body.x, res.body.y, newDef.colorLight, 18, 1.1);
        renderer.spawnFloatingText(res.body.x, res.body.y - newDef.r * 0.5, '+' + newDef.points, '#2DD4BF', 1.1);
        if (markDiscovered(res.tier)) {
          SM.Audio.playDiscovery();
          renderEvolutionLadder();
          renderAtlasGrid();
          showToast(SM.I18N.t('discoveryTitle'), SM.I18N.planetName(res.tier), res.tier);
          checkAutoSkinUnlocks();
        }
        evaluateSessionQuests(res.tier);
        persistProgress();
        updateBoosterUI();
      }
    }
  }

  function bindEvents() {
    // Hero & Modal Buttons
    document.getElementById('btn-play').addEventListener('click', function () {
      SM.Audio.unlock();
      startNewRun();
    });

    document.getElementById('btn-play-again').addEventListener('click', function () {
      SM.Audio.unlock();
      if (SM.Analytics) SM.Analytics.trackInterstitial();
      SM.YandexSDK.showFullscreenAdv(function () {
        startNewRun();
      });
    });

    document.getElementById('btn-second-chance').addEventListener('click', function () {
      SM.Audio.unlock();
      SM.YandexSDK.showRewardedVideo({
        onRewarded: function () {
          state.secondChanceUsed = true;
          var cleared = physics.clearTopDangerBodies(3);
          for (var i = 0; i < cleared.length; i++) {
            var b = cleared[i];
            renderer.spawnBurst(b.x, b.y, SM.PLANETS.get(b.tier).colorLight, 16, 1.1);
          }
          SM.Audio.playBooster('zap');
          if (SM.Analytics) {
            SM.Analytics.trackRewarded('second_chance');
            SM.Analytics.trackSecondChance();
          }
          dom.gameoverOverlay.classList.add('hidden');
          state.mode = 'playing';
          SM.YandexSDK.gameplayStart();
        }
      });
    });

    document.getElementById('btn-restart').addEventListener('click', function () {
      SM.Audio.unlock();
      if (state.mode === 'menu') {
        startNewRun();
        return;
      }
      if (SM.Analytics) SM.Analytics.trackInterstitial();
      SM.YandexSDK.showFullscreenAdv(function () {
        startNewRun();
      });
    });

    document.addEventListener('contextmenu', function (e) {
      e.preventDefault();
    });

    document.getElementById('btn-sound').addEventListener('click', function () {
      SM.Audio.unlock();
      SM.Audio.setUserMuted(!SM.Audio.isUserMuted());
      updateSoundUI();
      persistProgress();
    });

    dom.btnPause.addEventListener('click', function () {
      SM.Audio.unlock();
      if (state.mode === 'playing') {
        openPause();
      } else if (state.mode === 'paused' && !dom.pauseOverlay.classList.contains('hidden')) {
        closePause();
      }
    });

    document.getElementById('btn-resume').addEventListener('click', function () {
      SM.Audio.unlock();
      closePause();
    });

    document.getElementById('btn-pause-restart').addEventListener('click', function () {
      SM.Audio.unlock();
      if (SM.Analytics) SM.Analytics.trackInterstitial();
      SM.YandexSDK.showFullscreenAdv(function () {
        startNewRun();
      });
    });

    document.getElementById('btn-main-menu').addEventListener('click', function () {
      SM.Audio.unlock();
      returnToMenu();
    });

    function toggleLanguage() {
      SM.I18N.toggleLang();
      applyTranslations();
    }

    document.getElementById('btn-lang').addEventListener('click', toggleLanguage);
    document.getElementById('btn-start-lang').addEventListener('click', toggleLanguage);
    document.getElementById('btn-pause-lang').addEventListener('click', toggleLanguage);

    document.getElementById('btn-atlas').addEventListener('click', function () {
      openAtlas();
    });

    document.getElementById('btn-close-atlas').addEventListener('click', closeAtlas);
    dom.atlasOverlay.addEventListener('click', function (e) {
      if (e.target === dom.atlasOverlay) closeAtlas();
    });

    document.getElementById('btn-daily-gift').addEventListener('click', function () {
      SM.Audio.unlock();
      openDailyModal();
    });
    document.getElementById('btn-close-daily').addEventListener('click', closeDailyModal);
    dom.dailyOverlay.addEventListener('click', function (e) {
      if (e.target === dom.dailyOverlay) closeDailyModal();
    });
    dom.btnClaimDaily.addEventListener('click', function () {
      SM.Audio.unlock();
      claimDailyGift();
    });

    document.getElementById('btn-skins').addEventListener('click', function () {
      SM.Audio.unlock();
      openSkinsModal();
    });
    document.getElementById('btn-pause-skins').addEventListener('click', function () {
      SM.Audio.unlock();
      openSkinsModal();
    });
    document.getElementById('btn-close-skins').addEventListener('click', closeSkinsModal);
    dom.skinsOverlay.addEventListener('click', function (e) {
      if (e.target === dom.skinsOverlay) closeSkinsModal();
    });

    document.getElementById('btn-cancel-booster').addEventListener('click', function () {
      state.boosterMode = null;
      updateBoosterUI();
    });

    dom.boosterBtns.shake.addEventListener('click', function () { activateBooster('shake'); });
    dom.boosterBtns.zap.addEventListener('click', function () { activateBooster('zap'); });
    dom.boosterBtns.evolve.addEventListener('click', function () { activateBooster('evolve'); });

    // Canvas Pointer Controls (Mouse + Touch)
    dom.canvas.addEventListener('pointerdown', function (e) {
      SM.Audio.unlock();
      if (state.mode !== 'playing') return;
      if (state.boosterMode) {
        var pt = renderer.screenToJarPoint(e.clientX, e.clientY);
        handleBoosterTap(pt.x, pt.y);
        return;
      }
      state.pointerActive = true;
      var def = SM.PLANETS.get(state.currentTier);
      state.aimTargetX = clamp(renderer.screenToJarX(e.clientX), def.r, SM.PhysicsConstants.JAR_W - def.r);
      state.aimX = state.aimTargetX;
      try {
        dom.canvas.setPointerCapture(e.pointerId);
      } catch (err) {}
    });

    dom.canvas.addEventListener('pointermove', function (e) {
      if (state.mode !== 'playing' || state.boosterMode) return;
      if (e.pointerType === 'mouse' || state.pointerActive) {
        var def = SM.PLANETS.get(state.currentTier);
        state.aimTargetX = clamp(renderer.screenToJarX(e.clientX), def.r, SM.PhysicsConstants.JAR_W - def.r);
      }
    });

    dom.canvas.addEventListener('pointerup', function (e) {
      if (!state.pointerActive) return;
      state.pointerActive = false;
      if (state.mode === 'playing' && !state.boosterMode) {
        var def = SM.PLANETS.get(state.currentTier);
        state.aimTargetX = clamp(renderer.screenToJarX(e.clientX), def.r, SM.PhysicsConstants.JAR_W - def.r);
        state.aimX = state.aimTargetX;
        dropCurrentPlanet();
      }
    });

    dom.canvas.addEventListener('pointercancel', function () {
      state.pointerActive = false;
    });

    // Keyboard Controls
    global.addEventListener('keydown', function (e) {
      if (e.code === 'Escape') {
        if (!dom.dailyOverlay.classList.contains('hidden')) {
          closeDailyModal();
        } else if (!dom.skinsOverlay.classList.contains('hidden')) {
          closeSkinsModal();
        } else if (!dom.atlasOverlay.classList.contains('hidden')) {
          closeAtlas();
        } else if (state.boosterMode) {
          state.boosterMode = null;
          updateBoosterUI();
        } else if (state.mode === 'playing') {
          openPause();
        } else if (state.mode === 'paused' && !dom.pauseOverlay.classList.contains('hidden')) {
          closePause();
        }
        return;
      }
      if (e.code === 'KeyP') {
        if (state.mode === 'playing') {
          openPause();
        } else if (state.mode === 'paused' && !dom.pauseOverlay.classList.contains('hidden')) {
          closePause();
        }
        return;
      }
      if (e.code === 'KeyM') {
        SM.Audio.setUserMuted(!SM.Audio.isUserMuted());
        updateSoundUI();
        persistProgress();
        return;
      }
      if (state.mode !== 'playing') return;

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        state.keysDown.left = true;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        state.keysDown.right = true;
      } else if (e.code === 'Space' || e.code === 'ArrowDown') {
        if (document.activeElement && document.activeElement.tagName === 'BUTTON' && e.code === 'Space') {
          return;
        }
        e.preventDefault();
        SM.Audio.unlock();
        dropCurrentPlanet();
      } else if (e.code === 'Digit1') {
        activateBooster('shake');
      } else if (e.code === 'Digit2') {
        activateBooster('zap');
      } else if (e.code === 'Digit3') {
        activateBooster('evolve');
      }
    });

    global.addEventListener('keyup', function (e) {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') state.keysDown.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') state.keysDown.right = false;
    });

    // Moderation-required focus/visibility pause & mute
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        SM.Audio.setSystemMuted(true);
        state.systemPaused = true;
      } else {
        SM.Audio.setSystemMuted(false);
        state.systemPaused = false;
        lastFrameAt = performance.now();
      }
    });

    global.addEventListener('blur', function () {
      SM.Audio.setSystemMuted(true);
    });

    global.addEventListener('focus', function () {
      if (!document.hidden) {
        SM.Audio.setSystemMuted(false);
        lastFrameAt = performance.now();
      }
    });

    global.addEventListener('resize', function () {
      if (renderer) renderer.resize();
    });
  }

  function renderHeroPlanets() {
    SM.renderPlanetIcon(document.getElementById('hero-planet-0'), 4, { size: 48 });
    SM.renderPlanetIcon(document.getElementById('hero-planet-1'), 8, { size: 64 });
    SM.renderPlanetIcon(document.getElementById('hero-planet-2'), 6, { size: 52 });
  }

  function gameLoop(now) {
    var dt = lastFrameAt ? Math.min(0.05, (now - lastFrameAt) / 1000) : 1 / 60;
    lastFrameAt = now;
    state.time += dt;

    if (!state.systemPaused && state.mode === 'playing') {
      // Smooth keyboard aim
      var def = SM.PLANETS.get(state.currentTier);
      var aimSpeed = 280;
      if (state.keysDown.left) state.aimTargetX -= aimSpeed * dt;
      if (state.keysDown.right) state.aimTargetX += aimSpeed * dt;
      state.aimTargetX = clamp(state.aimTargetX, def.r, SM.PhysicsConstants.JAR_W - def.r);
      state.aimX += (state.aimTargetX - state.aimX) * Math.min(1, dt * 18);

      // Drop cooldown
      if (!state.canDrop) {
        state.dropCooldown -= dt;
        if (state.dropCooldown <= 0) {
          state.canDrop = true;
        }
      }

      // Combo timer
      if (state.comboTimer > 0) {
        state.comboTimer -= dt;
        if (state.comboTimer <= 0) {
          state.comboCount = 0;
        }
      }

      physics.update(dt);

      // Show danger warning banner smoothly
      if (physics.dangerTimer > 0.35) {
        dom.dangerBanner.classList.remove('hidden');
      } else {
        dom.dangerBanner.classList.add('hidden');
      }
    }

    renderer.updateEffects(dt);
    renderer.render({
      time: state.time,
      mode: state.mode,
      physics: physics,
      currentTier: state.currentTier,
      aimX: state.aimX,
      canDrop: state.canDrop,
      boosterMode: state.boosterMode
    });

    global.requestAnimationFrame(gameLoop);
  }

  function boot() {
    cacheDom();
    if (SM.Analytics) SM.Analytics.init();
    physics = new SM.PhysicsEngine({
      onMerge: handleMerge,
      onSupernova: handleSupernova,
      onBounce: function (intensity) { SM.Audio.playBounce(intensity); },
      onGameOver: triggerGameOver
    });
    renderer = new SM.Renderer(dom.canvas);

    renderHeroPlanets();
    bindEvents();

    SM.YandexSDK.init({
      onPause: function () {
        state.systemPaused = true;
        SM.Audio.setSystemMuted(true);
      },
      onResume: function () {
        state.systemPaused = false;
        SM.Audio.setSystemMuted(false);
        lastFrameAt = performance.now();
      }
    }).then(function (env) {
      SM.I18N.setLang(env.lang);
      state.bestScore = env.data.bestScore || 0;
      state.discovered = Array.isArray(env.data.discoveredTiers) && env.data.discoveredTiers.length
        ? env.data.discoveredTiers
        : [0, 1, 2, 3, 4];
      state.dailyStreak = env.data.dailyStreak || 0;
      state.lastDailyClaim = env.data.lastDailyClaim || '';
      state.unlockedSkins = Array.isArray(env.data.unlockedSkins) && env.data.unlockedSkins.length
        ? env.data.unlockedSkins
        : ['classic'];
      state.activeSkin = env.data.activeSkin || 'classic';
      state.totalQuestsCompleted = env.data.totalQuestsCompleted || 0;
      state.bankedBoosters = env.data.bankedBoosters || { shake: 0, zap: 0, evolve: 0 };
      SM.YandexSDK.setNoAds(!!env.data.noAds);
      SM.Audio.setUserMuted(!!env.data.soundMuted);

      applySkin(state.activeSkin);
      initSessionQuests();
      state.currentTier = SM.PLANETS.pickSpawnTier(0);
      state.nextTier = SM.PLANETS.pickSpawnTier(0);

      updateScoreUI();
      applyTranslations();
      updateBoosterUI();
      updatePauseButtonState();

      global.requestAnimationFrame(function (t) {
        lastFrameAt = t;
        gameLoop(t);
        SM.YandexSDK.ready();
        if (SM.Analytics) SM.Analytics.trackSessionStart(SM.I18N.getLang(), SM.YandexSDK.getPlatformId());
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
