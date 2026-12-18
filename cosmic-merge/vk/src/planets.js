(function (global) {
  'use strict';

  var SM = (global.SpaceMerge = global.SpaceMerge || {});

  var TIERS = [
    {
      tier: 0,
      id: 'starlet',
      r: 16,
      points: 2,
      colorLight: '#FFF3B0',
      colorMid: '#FFD166',
      colorDark: '#F59E0B',
      accent: '#FFFFFF',
      style: 'starlet'
    },
    {
      tier: 1,
      id: 'asteroid',
      r: 22,
      points: 4,
      colorLight: '#B4CCE4',
      colorMid: '#8FB3D9',
      colorDark: '#4E6E91',
      accent: '#375170',
      style: 'asteroid'
    },
    {
      tier: 2,
      id: 'moon',
      r: 28,
      points: 8,
      colorLight: '#F8FBFF',
      colorMid: '#E6EDF7',
      colorDark: '#A8B9D0',
      accent: '#8E9FB7',
      style: 'moon'
    },
    {
      tier: 3,
      id: 'mercury',
      r: 35,
      points: 16,
      colorLight: '#F2C194',
      colorMid: '#DF9E68',
      colorDark: '#A86432',
      accent: '#864B21',
      style: 'mercury'
    },
    {
      tier: 4,
      id: 'mars',
      r: 43,
      points: 32,
      colorLight: '#FF9076',
      colorMid: '#F2674A',
      colorDark: '#B83B24',
      accent: '#F8FAFC',
      style: 'mars'
    },
    {
      tier: 5,
      id: 'venus',
      r: 52,
      points: 64,
      colorLight: '#FFE099',
      colorMid: '#F5B056',
      colorDark: '#C97324',
      accent: '#FFF2CC',
      style: 'venus'
    },
    {
      tier: 6,
      id: 'earth',
      r: 62,
      points: 128,
      colorLight: '#67C6FF',
      colorMid: '#2896E3',
      colorDark: '#145FA0',
      accent: '#3AD18A',
      style: 'earth'
    },
    {
      tier: 7,
      id: 'neptune',
      r: 73,
      points: 256,
      colorLight: '#66D4FF',
      colorMid: '#2475E8',
      colorDark: '#133E91',
      accent: '#99E6FF',
      style: 'neptune'
    },
    {
      tier: 8,
      id: 'saturn',
      r: 85,
      points: 512,
      colorLight: '#FFE79E',
      colorMid: '#ECC46C',
      colorDark: '#B88635',
      accent: '#38BDF8',
      style: 'saturn'
    },
    {
      tier: 9,
      id: 'jupiter',
      r: 98,
      points: 1024,
      colorLight: '#F6D7A7',
      colorMid: '#E48257',
      colorDark: '#A84B28',
      accent: '#FF6B4A',
      style: 'jupiter'
    },
    {
      tier: 10,
      id: 'sun',
      r: 114,
      points: 2048,
      colorLight: '#FFF7C2',
      colorMid: '#FFBB1C',
      colorDark: '#F97316',
      accent: '#FFF3B0',
      style: 'sun'
    }
  ];

  function pickSpawnTier(score) {
    var r = Math.random();
    if (score < 80) {
      if (r < 0.36) return 0;
      if (r < 0.68) return 1;
      if (r < 0.88) return 2;
      return 3;
    }
    if (r < 0.30) return 0;
    if (r < 0.58) return 1;
    if (r < 0.80) return 2;
    if (r < 0.93) return 3;
    return 4;
  }

  SM.PLANETS = {
    TIERS: TIERS,
    MAX_TIER: TIERS.length - 1,
    SUPERNOVA_BONUS: 2500,
    get: function (tier) {
      return TIERS[Math.max(0, Math.min(TIERS.length - 1, tier))];
    },
    pickSpawnTier: pickSpawnTier
  };
})(window);
