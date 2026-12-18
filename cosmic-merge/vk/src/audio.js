(function (global) {
  'use strict';

  var SM = (global.SpaceMerge = global.SpaceMerge || {});

  var ctx = null;
  var userMuted = false;
  var systemMuted = false;
  var lastBounceAt = 0;

  // Pentatonic frequencies for pleasant, never-harsh merge chimes
  var SCALE = [
    261.63, 293.66, 329.63, 392.00, 440.00,
    523.25, 587.33, 659.25, 783.99, 880.00,
    1046.50, 1174.66
  ];

  function ensureContext() {
    if (userMuted || systemMuted) return null;
    if (!ctx) {
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        ctx = new AudioCtx();
      } catch (e) {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  function playTone(freq, endFreq, duration, type, gainPeak, delay) {
    var ac = ensureContext();
    if (!ac) return;
    var start = ac.currentTime + (delay || 0);
    var osc = ac.createOscillator();
    var gain = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainPeak || 0.12, start + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  SM.Audio = {
    unlock: function () {
      if (!ctx) {
        var AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (AudioCtx) {
          try {
            ctx = new AudioCtx();
          } catch (e) {
            return;
          }
        }
      }
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
    },

    setUserMuted: function (muted) {
      userMuted = !!muted;
      if (ctx) {
        if (userMuted || systemMuted) {
          ctx.suspend().catch(function () {});
        } else {
          ctx.resume().catch(function () {});
        }
      }
    },

    isUserMuted: function () {
      return userMuted;
    },

    setSystemMuted: function (muted) {
      systemMuted = !!muted;
      if (ctx) {
        if (userMuted || systemMuted) {
          ctx.suspend().catch(function () {});
        } else {
          ctx.resume().catch(function () {});
        }
      }
    },

    playDrop: function () {
      playTone(460, 210, 0.12, 'sine', 0.08, 0);
    },

    playBounce: function (intensity) {
      var now = performance.now();
      if (now - lastBounceAt < 45) return;
      lastBounceAt = now;
      var vol = Math.min(0.075, Math.max(0.015, intensity * 0.06));
      var pitch = 150 + Math.min(120, intensity * 80);
      playTone(pitch, pitch * 0.72, 0.065, 'triangle', vol, 0);
    },

    playMerge: function (tier, combo) {
      var idx = Math.min(SCALE.length - 1, Math.max(0, tier + Math.min(3, (combo || 1) - 1)));
      var base = SCALE[idx];
      playTone(base, base * 1.12, 0.18, 'triangle', 0.13, 0);
      playTone(base * 1.5, base * 1.5, 0.22, 'sine', 0.08, 0.035);
    },

    playDiscovery: function () {
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) {
        playTone(notes[i], notes[i], 0.19, 'sine', 0.10, i * 0.065);
      }
    },

    playSupernova: function () {
      playTone(220, 880, 0.45, 'sawtooth', 0.06, 0);
      playTone(523.25, 1046.5, 0.5, 'sine', 0.13, 0.08);
      playTone(659.25, 1318.5, 0.5, 'triangle', 0.10, 0.12);
    },

    playBooster: function (type) {
      if (type === 'shake') {
        playTone(180, 320, 0.16, 'triangle', 0.12, 0);
        playTone(260, 140, 0.18, 'triangle', 0.10, 0.10);
      } else if (type === 'zap') {
        playTone(960, 240, 0.22, 'sine', 0.12, 0);
      } else {
        playTone(440, 880, 0.20, 'triangle', 0.11, 0);
        playTone(659.25, 987.77, 0.22, 'sine', 0.09, 0.06);
      }
    },

    playGameOver: function () {
      playTone(392.00, 349.23, 0.22, 'triangle', 0.10, 0);
      playTone(329.63, 293.66, 0.24, 'triangle', 0.10, 0.18);
      playTone(261.63, 220.00, 0.36, 'sine', 0.10, 0.36);
    }
  };
})(window);
