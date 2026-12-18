(function (global) {
  'use strict';

  var SM = (global.SpaceMerge = global.SpaceMerge || {});

  var CANVAS_W = 420;
  var CANVAS_H = 560;
  var JAR_X = 20;
  var JAR_Y = 42;

  // Strictly curated observatory themes (ZERO purple/violet!)
  var SKINS = {
    classic: {
      bgStops: ['#0D1E3B', '#081326', '#050C1A'],
      nebulaA: 'rgba(56, 189, 248, 0.08)',
      nebulaB: 'rgba(246, 185, 59, 0.06)',
      jarFill: 'rgba(10, 22, 42, 0.72)',
      jarRim: 'rgba(125, 196, 255, 0.34)',
      reflect: 'rgba(125, 196, 255, 0.10)',
      capColor: '#F6B93B',
      ufoHull: '#F6B93B',
      ufoDome: '#7DD3FC',
      beamColor: 'rgba(56, 189, 248, 0.35)',
      aimColor: 'rgba(56, 189, 248, 0.40)',
      starTints: ['#FFD166', '#7DD3FC', '#E2E8F0']
    },
    frost: {
      bgStops: ['#0B2C3F', '#061B2A', '#030E18'],
      nebulaA: 'rgba(103, 232, 249, 0.14)',
      nebulaB: 'rgba(45, 212, 191, 0.12)',
      jarFill: 'rgba(7, 29, 44, 0.74)',
      jarRim: 'rgba(103, 232, 249, 0.50)',
      reflect: 'rgba(186, 243, 255, 0.14)',
      capColor: '#38BDF8',
      ufoHull: '#38BDF8',
      ufoDome: '#E0F7FF',
      beamColor: 'rgba(45, 212, 191, 0.36)',
      aimColor: 'rgba(103, 232, 249, 0.45)',
      starTints: ['#BAE6FD', '#5EEAD4', '#F0F9FF']
    },
    solar: {
      bgStops: ['#221B12', '#13110E', '#0A0908'],
      nebulaA: 'rgba(246, 185, 59, 0.13)',
      nebulaB: 'rgba(255, 107, 74, 0.09)',
      jarFill: 'rgba(22, 18, 13, 0.74)',
      jarRim: 'rgba(246, 185, 59, 0.48)',
      reflect: 'rgba(255, 214, 102, 0.11)',
      capColor: '#FFD166',
      ufoHull: '#FFD166',
      ufoDome: '#5EEAD4',
      beamColor: 'rgba(246, 185, 59, 0.35)',
      aimColor: 'rgba(246, 185, 59, 0.44)',
      starTints: ['#FFE08A', '#FDBA74', '#FEF9C3']
    }
  };

  function getSkinPalette(skinId) {
    return SKINS[skinId] || SKINS.classic;
  }

  function createStars(count, skinId) {
    var tints = getSkinPalette(skinId).starTints;
    var stars = [];
    for (var i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * CANVAS_W,
        y: Math.random() * CANVAS_H,
        r: 0.6 + Math.random() * 1.5,
        phase: Math.random() * Math.PI * 2,
        speed: 0.7 + Math.random() * 1.8,
        tint: i % 5 === 0 ? tints[0] : i % 3 === 0 ? tints[1] : tints[2]
      });
    }
    return stars;
  }

  function roundedJarPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.closePath();
  }

  function drawPlanetArtwork(ctx, def, cx, cy, r, angle, time, faceInfo, isPreview) {
    ctx.save();
    ctx.translate(cx, cy);

    // Subtle soft ambient drop shadow inside jar
    if (!isPreview) {
      ctx.beginPath();
      ctx.arc(0, r * 0.1, r * 1.02, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(2, 6, 16, 0.34)';
      ctx.fill();
    }

    // Saturn back ring behind sphere
    if (def.style === 'saturn') {
      drawSaturnRing(ctx, r, angle, true);
    }

    // Sun animated flare corona
    if (def.style === 'sun') {
      drawSunCorona(ctx, r, time, def);
    }

    // Starlet soft outer halo
    if (def.style === 'starlet') {
      var halo = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.38);
      halo.addColorStop(0, 'rgba(255, 225, 120, 0.42)');
      halo.addColorStop(1, 'rgba(255, 209, 102, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.38, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sphere body clipped
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();

    // Base 3D-like sphere gradient
    var grad = ctx.createRadialGradient(-r * 0.34, -r * 0.34, r * 0.12, 0, 0, r * 1.08);
    grad.addColorStop(0, def.colorLight);
    grad.addColorStop(0.58, def.colorMid);
    grad.addColorStop(1, def.colorDark);
    ctx.fillStyle = grad;
    ctx.fillRect(-r - 2, -r - 2, r * 2 + 4, r * 2 + 4);

    // Rotating surface details
    ctx.save();
    ctx.rotate(angle || 0);
    drawSurfaceDetails(ctx, def, r, time);
    ctx.restore();

    // Rim lighting & bottom shading
    var rim = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.25, 0, 0, r);
    rim.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    rim.addColorStop(0.7, 'rgba(255, 255, 255, 0)');
    rim.addColorStop(1, 'rgba(5, 12, 28, 0.32)');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Specular highlight bubble
    ctx.beginPath();
    ctx.ellipse(-r * 0.36, -r * 0.38, r * 0.24, r * 0.13, -0.65, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fill();

    ctx.restore(); // end sphere clip

    // Crisp dark-tinted edge outline for figure-ground separation
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1.2, r * 0.045);
    ctx.strokeStyle = def.style === 'sun' ? 'rgba(255, 243, 176, 0.65)' : 'rgba(8, 18, 36, 0.42)';
    ctx.stroke();

    // Saturn front ring over sphere
    if (def.style === 'saturn') {
      drawSaturnRing(ctx, r, angle, false);
    }

    // Expressive adorable face (kept mostly upright so eyes remain readable)
    if (faceInfo) {
      drawFace(ctx, def, r, angle, faceInfo);
    }

    ctx.restore();
  }

  function drawSunCorona(ctx, r, time, def) {
    var rays = 12;
    ctx.save();
    ctx.rotate(time * 0.28);
    var glow = ctx.createRadialGradient(0, 0, r * 0.85, 0, 0, r * 1.24);
    glow.addColorStop(0, 'rgba(255, 214, 70, 0.55)');
    glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.24, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 232, 130, 0.52)';
    for (var i = 0; i < rays; i++) {
      var a = (i / rays) * Math.PI * 2;
      var pulse = 1 + Math.sin(time * 3 + i * 1.7) * 0.05;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-r * 0.14, -r * 0.94);
      ctx.lineTo(0, -r * 1.18 * pulse);
      ctx.lineTo(r * 0.14, -r * 0.94);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawSaturnRing(ctx, r, angle, isBack) {
    ctx.save();
    ctx.rotate(Math.sin((angle || 0) * 0.35) * 0.14 - 0.26);
    ctx.beginPath();
    var startAngle = isBack ? Math.PI : 0;
    var endAngle = isBack ? Math.PI * 2 : Math.PI;
    ctx.ellipse(0, 0, r * 1.56, r * 0.38, 0, startAngle, endAngle);
    ctx.lineWidth = Math.max(4, r * 0.17);
    ctx.strokeStyle = 'rgba(250, 212, 125, 0.82)';
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.42, r * 0.33, 0, startAngle, endAngle);
    ctx.lineWidth = Math.max(1.5, r * 0.055);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.62)';
    ctx.stroke();
    ctx.restore();
  }

  function drawSurfaceDetails(ctx, def, r, time) {
    var st = def.style;
    if (st === 'starlet') {
      // Soft four-point star glint inside
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.65);
      ctx.quadraticCurveTo(r * 0.1, -r * 0.1, r * 0.65, 0);
      ctx.quadraticCurveTo(r * 0.1, r * 0.1, 0, r * 0.65);
      ctx.quadraticCurveTo(-r * 0.1, r * 0.1, -r * 0.65, 0);
      ctx.quadraticCurveTo(-r * 0.1, -r * 0.1, 0, -r * 0.65);
      ctx.fill();
    } else if (st === 'asteroid') {
      ctx.fillStyle = def.accent;
      ctx.globalAlpha = 0.55;
      drawSpot(ctx, -r * 0.38, -r * 0.18, r * 0.22);
      drawSpot(ctx, r * 0.32, r * 0.26, r * 0.18);
      drawSpot(ctx, r * 0.14, -r * 0.44, r * 0.14);
      ctx.globalAlpha = 1;
    } else if (st === 'moon') {
      ctx.fillStyle = 'rgba(130, 152, 180, 0.48)';
      drawSpot(ctx, -r * 0.36, r * 0.18, r * 0.20);
      drawSpot(ctx, r * 0.34, -r * 0.24, r * 0.17);
      drawSpot(ctx, -r * 0.10, -r * 0.48, r * 0.12);
      drawSpot(ctx, r * 0.22, r * 0.42, r * 0.10);
    } else if (st === 'mercury') {
      ctx.fillStyle = 'rgba(116, 62, 24, 0.40)';
      drawSpot(ctx, -r * 0.42, -r * 0.15, r * 0.18);
      drawSpot(ctx, r * 0.35, r * 0.12, r * 0.20);
      drawSpot(ctx, 0, r * 0.44, r * 0.14);
    } else if (st === 'mars') {
      // Polar ice cap + rust plains
      ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.88, r * 0.42, r * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(140, 38, 22, 0.35)';
      drawSpot(ctx, -r * 0.35, r * 0.24, r * 0.24);
      drawSpot(ctx, r * 0.40, -r * 0.12, r * 0.16);
    } else if (st === 'venus') {
      ctx.fillStyle = 'rgba(255, 244, 210, 0.36)';
      drawBand(ctx, -r * 0.45, r, r * 0.18, 0.14);
      drawBand(ctx, r * 0.08, r, r * 0.15, -0.10);
      drawBand(ctx, r * 0.52, r, r * 0.14, 0.08);
    } else if (st === 'earth') {
      // Continents
      ctx.fillStyle = def.accent;
      ctx.beginPath();
      ctx.ellipse(-r * 0.35, -r * 0.16, r * 0.34, r * 0.24, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(r * 0.38, r * 0.22, r * 0.30, r * 0.22, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(r * 0.18, -r * 0.48, r * 0.22, r * 0.12, 0.2, 0, Math.PI * 2);
      ctx.fill();
      // White cloud wisps
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.18, r * 0.46, r * 0.28, r * 0.08, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(r * 0.36, -r * 0.20, r * 0.22, r * 0.07, -0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (st === 'neptune') {
      ctx.fillStyle = 'rgba(153, 230, 255, 0.32)';
      drawBand(ctx, -r * 0.36, r, r * 0.13, -0.06);
      drawBand(ctx, r * 0.20, r, r * 0.11, 0.06);
      ctx.fillStyle = 'rgba(13, 42, 110, 0.45)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, r * 0.38, r * 0.18, r * 0.11, 0.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (st === 'saturn') {
      ctx.fillStyle = 'rgba(255, 245, 204, 0.35)';
      drawBand(ctx, -r * 0.42, r, r * 0.14, 0);
      drawBand(ctx, r * 0.05, r, r * 0.12, 0);
      drawBand(ctx, r * 0.46, r, r * 0.12, 0);
    } else if (st === 'jupiter') {
      ctx.fillStyle = 'rgba(246, 215, 167, 0.65)';
      drawBand(ctx, -r * 0.50, r, r * 0.16, 0);
      drawBand(ctx, -r * 0.10, r, r * 0.14, 0);
      drawBand(ctx, r * 0.36, r, r * 0.16, 0);
      ctx.fillStyle = 'rgba(168, 75, 40, 0.48)';
      drawBand(ctx, -r * 0.30, r, r * 0.10, 0);
      // Great Coral Spot
      ctx.fillStyle = def.accent;
      ctx.beginPath();
      ctx.ellipse(r * 0.36, r * 0.28, r * 0.20, r * 0.13, -0.15, 0, Math.PI * 2);
      ctx.fill();
    } else if (st === 'sun') {
      ctx.fillStyle = 'rgba(255, 255, 230, 0.35)';
      var pulse = Math.sin(time * 2.5) * r * 0.04;
      drawSpot(ctx, -r * 0.28, -r * 0.26, r * 0.28 + pulse);
      drawSpot(ctx, r * 0.34, r * 0.24, r * 0.22);
    }
  }

  function drawSpot(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBand(ctx, y, r, thickness, tilt) {
    ctx.save();
    ctx.rotate(tilt || 0);
    ctx.fillRect(-r * 1.2, y - thickness * 0.5, r * 2.4, thickness);
    ctx.restore();
  }

  function drawFace(ctx, def, r, angle, faceInfo) {
    var state = faceInfo.state || 'happy';
    var blinking = !!faceInfo.blinking;
    var lookX = faceInfo.lookX || 0;
    var lookY = faceInfo.lookY || 0;

    ctx.save();
    // Keep faces mostly upright even while planet rolls
    ctx.rotate(Math.sin(angle || 0) * 0.22);

    var eyeOffsetX = r * 0.30;
    var eyeY = r * 0.02;
    var eyeR = Math.max(2.1, r * 0.11);
    var ink = '#0B162C';

    // Rosy cheeks
    ctx.fillStyle = def.style === 'mars' ? 'rgba(255, 214, 170, 0.42)' : 'rgba(255, 110, 128, 0.38)';
    ctx.beginPath();
    ctx.ellipse(-eyeOffsetX * 1.25, eyeY + r * 0.20, r * 0.13, r * 0.08, 0, 0, Math.PI * 2);
    ctx.ellipse(eyeOffsetX * 1.25, eyeY + r * 0.20, r * 0.13, r * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    if (blinking || state === 'cheer') {
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.6, r * 0.07);
      ctx.lineCap = 'round';
      for (var s = -1; s <= 1; s += 2) {
        ctx.beginPath();
        if (state === 'cheer') {
          ctx.arc(s * eyeOffsetX, eyeY + eyeR * 0.25, eyeR * 0.95, Math.PI * 1.15, Math.PI * 1.85);
        } else {
          ctx.moveTo(s * eyeOffsetX - eyeR, eyeY);
          ctx.lineTo(s * eyeOffsetX + eyeR, eyeY);
        }
        ctx.stroke();
      }
    } else {
      for (var s = -1; s <= 1; s += 2) {
        var ex = s * eyeOffsetX;
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(ex + lookX * eyeR * 0.22, eyeY + lookY * eyeR * 0.18, eyeR, 0, Math.PI * 2);
        ctx.fill();

        // Catchlight
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex - eyeR * 0.28 + lookX * eyeR * 0.15, eyeY - eyeR * 0.28, eyeR * 0.38, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Mouth
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineWidth = Math.max(1.5, r * 0.065);
    ctx.lineCap = 'round';
    var mouthY = eyeY + r * 0.21;

    if (state === 'surprised') {
      ctx.beginPath();
      ctx.arc(0, mouthY + r * 0.03, Math.max(2, r * 0.10), 0, Math.PI * 2);
      ctx.fill();
    } else if (state === 'nervous') {
      ctx.beginPath();
      ctx.moveTo(-r * 0.15, mouthY + r * 0.04);
      ctx.quadraticCurveTo(-r * 0.07, mouthY - r * 0.03, 0, mouthY + r * 0.03);
      ctx.quadraticCurveTo(r * 0.07, mouthY + r * 0.09, r * 0.15, mouthY + r * 0.02);
      ctx.stroke();
    } else if (state === 'cheer') {
      ctx.beginPath();
      ctx.arc(0, mouthY - r * 0.02, r * 0.17, 0.1, Math.PI - 0.1);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, mouthY - r * 0.02, r * 0.14, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function Renderer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.skinId = 'classic';
    this.stars = createStars(72, this.skinId);
    this.particles = [];
    this.rings = [];
    this.floatingTexts = [];
    this.shakeTime = 0;
    this.shakeMagnitude = 0;
    this.reducedMotion = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.resize();
  }

  Renderer.prototype.setSkin = function (skinId) {
    this.skinId = SKINS[skinId] ? skinId : 'classic';
    var tints = getSkinPalette(this.skinId).starTints;
    for (var i = 0; i < this.stars.length; i++) {
      this.stars[i].tint = i % 5 === 0 ? tints[0] : i % 3 === 0 ? tints[1] : tints[2];
    }
  };

  Renderer.prototype.resize = function () {
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    this.dpr = dpr;
    this.canvas.width = CANVAS_W * dpr;
    this.canvas.height = CANVAS_H * dpr;
  };

  Renderer.prototype.screenToJarX = function (clientX) {
    var rect = this.canvas.getBoundingClientRect();
    if (!rect.width) return SM.PhysicsConstants.JAR_W / 2;
    var canvasX = ((clientX - rect.left) / rect.width) * CANVAS_W;
    return canvasX - JAR_X;
  };

  Renderer.prototype.screenToJarPoint = function (clientX, clientY) {
    var rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    var cx = ((clientX - rect.left) / rect.width) * CANVAS_W;
    var cy = ((clientY - rect.top) / rect.height) * CANVAS_H;
    return { x: cx - JAR_X, y: cy - JAR_Y };
  };

  Renderer.prototype.triggerShake = function (mag, dur) {
    if (this.reducedMotion) return;
    this.shakeMagnitude = Math.max(this.shakeMagnitude, mag || 5);
    this.shakeTime = Math.max(this.shakeTime, dur || 0.25);
  };

  Renderer.prototype.spawnBurst = function (jarX, jarY, color, count, radiusScale) {
    var n = this.reducedMotion ? Math.min(6, count || 12) : (count || 16);
    var speedScale = radiusScale || 1;
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      var spd = (65 + Math.random() * 145) * speedScale;
      this.particles.push({
        x: jarX,
        y: jarY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 35,
        r: 2.2 + Math.random() * 3.4,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        color: i % 3 === 0 ? '#FFFFFF' : color,
        star: i % 2 === 0
      });
    }
    this.rings.push({
      x: jarX,
      y: jarY,
      r: 8,
      maxR: 36 * speedScale + 22,
      life: 0.38,
      maxLife: 0.38,
      color: color
    });
  };

  Renderer.prototype.spawnFloatingText = function (jarX, jarY, text, color, scale) {
    this.floatingTexts.push({
      x: jarX,
      y: jarY,
      text: text,
      color: color || '#FFD166',
      scale: scale || 1,
      life: 0.95,
      maxLife: 0.95
    });
  };

  Renderer.prototype.updateEffects = function (dt) {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeMagnitude = 0;
    }

    for (var i = this.particles.length - 1; i >= 0; i--) {
      var p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += 260 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
    }

    for (var i = this.rings.length - 1; i >= 0; i--) {
      var ring = this.rings[i];
      ring.life -= dt;
      if (ring.life <= 0) {
        this.rings.splice(i, 1);
      }
    }

    for (var i = this.floatingTexts.length - 1; i >= 0; i--) {
      var ft = this.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y -= 36 * dt;
    }
  };

  Renderer.prototype.render = function (state) {
    var ctx = this.ctx;
    var time = state.time || 0;
    var physics = state.physics;
    var jarW = SM.PhysicsConstants.JAR_W;
    var jarH = SM.PhysicsConstants.JAR_H;
    var dangerY = SM.PhysicsConstants.DANGER_Y;
    var dangerLimit = SM.PhysicsConstants.DANGER_LIMIT;
    var pal = getSkinPalette(this.skinId);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Deep Observatory Cosmos Background (NO purple/violet!)
    var bg = ctx.createRadialGradient(CANVAS_W * 0.5, CANVAS_H * 0.28, 30, CANVAS_W * 0.5, CANVAS_H * 0.5, CANVAS_H * 0.85);
    bg.addColorStop(0, pal.bgStops[0]);
    bg.addColorStop(0.55, pal.bgStops[1]);
    bg.addColorStop(1, pal.bgStops[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Soft nebula wisps matching active observatory skin
    var tealGlow = ctx.createRadialGradient(CANVAS_W * 0.18, CANVAS_H * 0.25, 10, CANVAS_W * 0.18, CANVAS_H * 0.25, 190);
    tealGlow.addColorStop(0, pal.nebulaA);
    tealGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = tealGlow;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    var goldGlow = ctx.createRadialGradient(CANVAS_W * 0.82, CANVAS_H * 0.72, 10, CANVAS_W * 0.82, CANVAS_H * 0.72, 180);
    goldGlow.addColorStop(0, pal.nebulaB);
    goldGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = goldGlow;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Twinkling stars
    for (var i = 0; i < this.stars.length; i++) {
      var st = this.stars[i];
      var alpha = this.reducedMotion ? 0.5 : 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(time * st.speed + st.phase));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = st.tint;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Optional damped screen shake
    if (this.shakeTime > 0 && !this.reducedMotion) {
      var decay = this.shakeTime * 4;
      var sx = (Math.random() - 0.5) * 2 * this.shakeMagnitude * Math.min(1, decay);
      var sy = (Math.random() - 0.5) * 2 * this.shakeMagnitude * Math.min(1, decay);
      ctx.translate(sx, sy);
    }

    // Translate into jar coordinates
    ctx.save();
    ctx.translate(JAR_X, JAR_Y);

    // 2. Glass Containment Jar Interior
    roundedJarPath(ctx, 0, 0, jarW, jarH, 24);
    ctx.fillStyle = pal.jarFill;
    ctx.fill();

    ctx.save();
    ctx.clip();

    // Subtle glass reflection strips
    var leftReflect = ctx.createLinearGradient(0, 0, 28, 0);
    leftReflect.addColorStop(0, pal.reflect);
    leftReflect.addColorStop(1, 'rgba(125, 196, 255, 0)');
    ctx.fillStyle = leftReflect;
    ctx.fillRect(0, 0, 28, jarH);

    var rightReflect = ctx.createLinearGradient(jarW - 22, 0, jarW, 0);
    rightReflect.addColorStop(0, 'rgba(125, 196, 255, 0)');
    rightReflect.addColorStop(1, pal.reflect);
    ctx.fillStyle = rightReflect;
    ctx.fillRect(jarW - 22, 0, 22, jarH);

    if (this.skinId === 'frost') {
      ctx.strokeStyle = 'rgba(186, 243, 255, 0.09)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(16, jarH - 84);
      ctx.lineTo(86, jarH - 14);
      ctx.moveTo(jarW - 76, 46);
      ctx.lineTo(jarW - 18, 104);
      ctx.stroke();
    } else if (this.skinId === 'solar') {
      ctx.strokeStyle = 'rgba(255, 214, 102, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(jarW * 0.5, jarH * 0.55, 118, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3. Danger Line
    var dangerRatio = Math.min(1, physics.dangerTimer / dangerLimit);
    var inDanger = dangerRatio > 0.05;
    ctx.save();
    ctx.setLineDash([8, 7]);
    ctx.lineWidth = inDanger ? 2.5 : 1.5;
    var pulseAlpha = inDanger ? 0.55 + 0.45 * Math.sin(time * 9) : 0.28;
    ctx.strokeStyle = inDanger ? 'rgba(255, 107, 74, ' + pulseAlpha.toFixed(2) + ')' : 'rgba(148, 197, 255, 0.26)';
    ctx.beginPath();
    ctx.moveTo(6, dangerY);
    ctx.lineTo(jarW - 6, dangerY);
    ctx.stroke();
    ctx.restore();

    if (inDanger) {
      // Subtle top danger tint
      var dangerGlow = ctx.createLinearGradient(0, 0, 0, dangerY);
      dangerGlow.addColorStop(0, 'rgba(255, 107, 74, ' + (0.24 * dangerRatio).toFixed(2) + ')');
      dangerGlow.addColorStop(1, 'rgba(255, 107, 74, 0)');
      ctx.fillStyle = dangerGlow;
      ctx.fillRect(0, 0, jarW, dangerY);

      // Radial warning countdown badge at right side of danger line
      var bx = jarW - 22;
      var by = dangerY - 18;
      ctx.beginPath();
      ctx.arc(bx, by, 12, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(17, 32, 59, 0.9)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx, by, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - dangerRatio));
      ctx.strokeStyle = '#FF6B4A';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#FFD6CC';
      ctx.font = '700 10px Rubik, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(Math.max(1, Math.ceil(dangerLimit - physics.dangerTimer)), bx, by + 0.5);
    }

    // 4. Dotted Aim Guide (only while playing & ready to drop & not targeting booster)
    if (state.mode === 'playing' && state.canDrop && !state.boosterMode) {
      var currentDef = SM.PLANETS.get(state.currentTier);
      var aimX = state.aimX;
      var landingY = physics.getLandingPreview(aimX, currentDef.r);

      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = pal.aimColor;
      ctx.beginPath();
      ctx.moveTo(aimX, SM.PhysicsConstants.SPAWN_Y + currentDef.r + 4);
      ctx.lineTo(aimX, landingY);
      ctx.stroke();
      ctx.restore();

      // Ghost target ring at landing spot
      ctx.save();
      ctx.beginPath();
      ctx.arc(aimX, landingY, currentDef.r, 0, Math.PI * 2);
      ctx.strokeStyle = pal.aimColor;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Render Physics Planet Bodies
    var bodies = physics.bodies;
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      var def = SM.PLANETS.get(b.tier);
      ctx.save();
      ctx.translate(b.x, b.y);
      var s = b.scaleAnim;
      if (s < 1) {
        // Elastic overshoot curve
        var t = s;
        var scale = 1 + Math.sin(t * Math.PI) * 0.16;
        ctx.scale(scale * (0.55 + 0.45 * t), scale * (0.55 + 0.45 * t));
      }

      var lookX = 0;
      var lookY = 0;
      if (state.mode === 'playing') {
        lookX = Math.max(-1, Math.min(1, (state.aimX - b.x) / 140));
        lookY = -0.35;
      }

      drawPlanetArtwork(ctx, def, 0, 0, b.r, b.angle, time, {
        state: b.faceState,
        blinking: b.blinkDuration > 0,
        lookX: lookX,
        lookY: lookY
      }, false);

      // Booster target reticle highlight
      if (state.boosterMode) {
        var validTarget = state.boosterMode === 'zap' || (state.boosterMode === 'evolve' && b.tier < SM.PLANETS.MAX_TIER);
        if (validTarget) {
          var ringPulse = 1 + 0.06 * Math.sin(time * 7 + b.id);
          ctx.beginPath();
          ctx.arc(0, 0, (b.r + 5) * ringPulse, 0, Math.PI * 2);
          ctx.strokeStyle = state.boosterMode === 'zap' ? '#FF6B4A' : '#2DD4BF';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      ctx.restore();
    }

    // 6. Held Planet & Cute UFO Claw Dropper (drawn near top of jar)
    if (state.mode === 'playing' && state.canDrop && !state.boosterMode) {
      var heldDef = SM.PLANETS.get(state.currentTier);
      var bob = this.reducedMotion ? 0 : Math.sin(time * 4) * 1.5;
      var dropY = SM.PhysicsConstants.SPAWN_Y + bob;
      drawPlanetArtwork(ctx, heldDef, state.aimX, dropY, heldDef.r, 0, time, {
        state: 'happy',
        blinking: false,
        lookX: 0,
        lookY: 0.4
      }, true);
    }

    // 7. Shockwave Rings & Particles inside jar
    for (var i = 0; i < this.rings.length; i++) {
      var ring = this.rings[i];
      var prog = 1 - ring.life / ring.maxLife;
      var curR = ring.r + (ring.maxR - ring.r) * prog;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, curR, 0, Math.PI * 2);
      ctx.strokeStyle = ring.color;
      ctx.globalAlpha = Math.max(0, 1 - prog) * 0.75;
      ctx.lineWidth = 3 * (1 - prog) + 1;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (var i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating score / combo labels
    for (var i = 0; i < this.floatingTexts.length; i++) {
      var ft = this.floatingTexts[i];
      var a = Math.min(1, (ft.life / ft.maxLife) * 1.6);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = '800 ' + Math.round(15 * ft.scale) + 'px Rubik, ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(7, 16, 31, 0.85)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore(); // end jar clip

    // Jar Rim Border & Observatory Brass Corner Brackets
    roundedJarPath(ctx, 0, 0, jarW, jarH, 24);
    ctx.lineWidth = 2;
    ctx.strokeStyle = inDanger ? 'rgba(255, 107, 74, 0.65)' : pal.jarRim;
    ctx.stroke();

    // Top rim caps
    drawRimCap(ctx, 0, 0, true, pal.capColor);
    drawRimCap(ctx, jarW, 0, false, pal.capColor);

    // UFO Dropper Ship hovering just above jar rim
    if (state.mode === 'playing' && !state.boosterMode) {
      drawUfoDropper(ctx, state.aimX, -14, state.canDrop, time, pal);
    }

    ctx.restore(); // end jar coordinates
    ctx.restore(); // end dpr scale
  };

  function drawRimCap(ctx, x, y, isLeft, capColor) {
    ctx.save();
    ctx.fillStyle = capColor || '#F6B93B';
    ctx.strokeStyle = '#0A1324';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(isLeft ? x + 2 : x - 2, y + 2, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawUfoDropper(ctx, x, y, hasCargo, time, pal) {
    ctx.save();
    ctx.translate(x, y);

    // Tractor beam glow when holding planet
    if (hasCargo) {
      var beam = ctx.createLinearGradient(0, 6, 0, 38);
      beam.addColorStop(0, (pal && pal.beamColor) || 'rgba(56, 189, 248, 0.35)');
      beam.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(-10, 6);
      ctx.lineTo(10, 6);
      ctx.lineTo(22, 38);
      ctx.lineTo(-22, 38);
      ctx.closePath();
      ctx.fill();
    }

    // Glass dome
    ctx.beginPath();
    ctx.arc(0, -3, 12, Math.PI, 0);
    ctx.fillStyle = (pal && pal.ufoDome) || '#7DD3FC';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#0A1324';
    ctx.stroke();

    // Brass-gold / Frost-cyan saucer hull
    ctx.beginPath();
    ctx.ellipse(0, 1, 22, 7.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = (pal && pal.ufoHull) || '#F6B93B';
    ctx.fill();
    ctx.strokeStyle = '#0A1324';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Little blinking lights
    var blink = Math.floor(time * 4) % 3;
    for (var i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(i * 9, 1, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = (i + 1) === blink ? '#FFFFFF' : '#0A1324';
      ctx.fill();
    }
    ctx.restore();
  }

  function renderPlanetIcon(canvas, tier, opts) {
    if (!canvas) return;
    var o = opts || {};
    var size = o.size || 44;
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    var ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    var def = SM.PLANETS.get(tier);
    var radius = def.style === 'saturn' ? size * 0.28 : size * 0.37;

    if (o.locked) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(148, 197, 255, 0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 197, 255, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#A7BCD6';
      ctx.font = '700 ' + Math.round(size * 0.34) + 'px Rubik, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', size / 2, size / 2 + 1);
    } else {
      drawPlanetArtwork(ctx, def, size / 2, size / 2, radius, 0, 0.6, {
        state: 'happy',
        blinking: false,
        lookX: 0,
        lookY: 0
      }, true);
    }
    ctx.restore();
  }

  SM.RendererConstants = {
    CANVAS_W: CANVAS_W,
    CANVAS_H: CANVAS_H,
    JAR_X: JAR_X,
    JAR_Y: JAR_Y
  };
  SM.SKINS = SKINS;
  SM.Renderer = Renderer;
  SM.renderPlanetIcon = renderPlanetIcon;
})(window);
