(function (global) {
  'use strict';

  var SM = (global.SpaceMerge = global.SpaceMerge || {});

  var JAR_W = 380;
  var JAR_H = 500;
  var DANGER_Y = 86;
  var SPAWN_Y = 44;
  var GRAVITY = 1280;
  var SUBSTEPS = 8;
  var RESTITUTION = 0.24;
  var FRICTION = 0.992;
  var ANGULAR_DAMPING = 0.97;
  var DANGER_LIMIT = 2.8;
  var DROP_GRACE = 1.2;
  var FIXED_DT = 1 / 60;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function PhysicsEngine(callbacks) {
    this.cb = callbacks || {};
    this.bodies = [];
    this.nextId = 1;
    this.accumulator = 0;
    this.dangerTimer = 0;
    this.gameOverFired = false;
  }

  PhysicsEngine.prototype.reset = function () {
    this.bodies = [];
    this.nextId = 1;
    this.accumulator = 0;
    this.dangerTimer = 0;
    this.gameOverFired = false;
  };

  PhysicsEngine.prototype.spawnBody = function (tier, x, y, opts) {
    var def = SM.PLANETS.get(tier);
    var r = def.r;
    var cx = clamp(x, r, JAR_W - r);
    var cy = clamp(y, r * 0.5, JAR_H - r);
    var o = opts || {};
    var body = {
      id: this.nextId++,
      tier: def.tier,
      x: cx,
      y: cy,
      vx: o.vx || 0,
      vy: o.vy || 0,
      r: r,
      mass: r * r,
      angle: o.angle !== undefined ? o.angle : (Math.random() - 0.5) * 0.4,
      omega: o.omega || 0,
      age: o.age || 0,
      scaleAnim: o.scaleAnim !== undefined ? o.scaleAnim : 1,
      cheerTimer: o.cheerTimer || 0,
      blinkTimer: 1.5 + Math.random() * 3.5,
      blinkDuration: 0,
      nervous: false,
      faceState: 'happy',
      merged: false
    };
    this.bodies.push(body);
    return body;
  };

  PhysicsEngine.prototype.update = function (dt) {
    var clampedDt = Math.min(0.05, Math.max(0, dt));
    this.accumulator += clampedDt;

    while (this.accumulator >= FIXED_DT) {
      this._stepFixed(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }

    // Smooth visual animations (scale pop-in, blink, expressions)
    for (var i = 0; i < this.bodies.length; i++) {
      var b = this.bodies[i];
      if (b.scaleAnim < 1) {
        b.scaleAnim = Math.min(1, b.scaleAnim + clampedDt * 5.5);
      }
      if (b.cheerTimer > 0) {
        b.cheerTimer = Math.max(0, b.cheerTimer - clampedDt);
      }
      if (b.blinkDuration > 0) {
        b.blinkDuration = Math.max(0, b.blinkDuration - clampedDt);
      } else {
        b.blinkTimer -= clampedDt;
        if (b.blinkTimer <= 0) {
          b.blinkDuration = 0.13;
          b.blinkTimer = 2.0 + Math.random() * 4.0;
        }
      }
      if (b.cheerTimer > 0) {
        b.faceState = 'cheer';
      } else if (b.nervous) {
        b.faceState = 'nervous';
      } else if (b.vy > 260) {
        b.faceState = 'surprised';
      } else {
        b.faceState = 'happy';
      }
    }
  };

  PhysicsEngine.prototype._stepFixed = function (dt) {
    var subDt = dt / SUBSTEPS;
    var airDamp = Math.pow(FRICTION, 1 / SUBSTEPS);
    var angDamp = Math.pow(ANGULAR_DAMPING, 1 / SUBSTEPS);
    var mergeQueue = [];
    var bodies = this.bodies;

    for (var i = 0; i < bodies.length; i++) {
      bodies[i].age += dt;
    }

    for (var s = 0; s < SUBSTEPS; s++) {
      // 1. Integrate forces & positions
      for (var i = 0; i < bodies.length; i++) {
        var b = bodies[i];
        if (b.merged) continue;
        b.vy += GRAVITY * subDt;
        b.vx *= airDamp;
        b.vy *= airDamp;
        b.omega *= angDamp;
        b.x += b.vx * subDt;
        b.y += b.vy * subDt;
        b.angle += b.omega * subDt;

        // 2. Walls & floor
        if (b.x < b.r) {
          b.x = b.r;
          if (b.vx < 0) {
            if (Math.abs(b.vx) > 95 && this.cb.onBounce) {
              this.cb.onBounce(Math.abs(b.vx) / 420);
            }
            b.vx = -b.vx * RESTITUTION;
            b.omega = b.vy / b.r * 0.25;
          }
        } else if (b.x > JAR_W - b.r) {
          b.x = JAR_W - b.r;
          if (b.vx > 0) {
            if (Math.abs(b.vx) > 95 && this.cb.onBounce) {
              this.cb.onBounce(Math.abs(b.vx) / 420);
            }
            b.vx = -b.vx * RESTITUTION;
            b.omega = -b.vy / b.r * 0.25;
          }
        }

        if (b.y > JAR_H - b.r) {
          b.y = JAR_H - b.r;
          if (b.vy > 0) {
            if (b.vy > 110 && this.cb.onBounce) {
              this.cb.onBounce(b.vy / 460);
            }
            b.vy = Math.abs(b.vy) < 28 ? 0 : -b.vy * RESTITUTION;
            b.vx *= 0.96;
            b.omega = (b.vx / b.r) * 0.65;
          }
        }
      }

      // 3. Pairwise circle collisions & merge detection
      var count = bodies.length;
      for (var i = 0; i < count; i++) {
        var a = bodies[i];
        if (a.merged) continue;

        for (var j = i + 1; j < count; j++) {
          var c = bodies[j];
          if (c.merged) continue;

          var dx = c.x - a.x;
          var dy = c.y - a.y;
          var minDist = a.r + c.r;
          var distSq = dx * dx + dy * dy;

          if (a.tier === c.tier) {
            var mergeThreshold = minDist + 1.5;
            if (distSq <= mergeThreshold * mergeThreshold) {
              a.merged = true;
              c.merged = true;
              var totalMass = a.mass + c.mass;
              mergeQueue.push({
                tier: a.tier,
                x: (a.x * a.mass + c.x * c.mass) / totalMass,
                y: (a.y * a.mass + c.y * c.mass) / totalMass,
                vx: (a.vx + c.vx) * 0.35,
                vy: (a.vy + c.vy) * 0.35
              });
              break;
            }
          }

          if (distSq >= minDist * minDist) continue;

          var dist = Math.sqrt(distSq);
          var nx, ny;
          if (dist < 0.0001) {
            nx = 0;
            ny = -1;
            dist = 0.0001;
          } else {
            nx = dx / dist;
            ny = dy / dist;
          }

          var overlap = minDist - dist;
          var invMassA = 1 / a.mass;
          var invMassC = 1 / c.mass;
          var invMassSum = invMassA + invMassC;

          // Positional correction with slop to keep stacks calm
          var slop = 0.2;
          if (overlap > slop) {
            var corr = ((overlap - slop) / invMassSum) * 0.82;
            a.x -= nx * corr * invMassA;
            a.y -= ny * corr * invMassA;
            c.x += nx * corr * invMassC;
            c.y += ny * corr * invMassC;
          }

          // Relative velocity
          var rvx = c.vx - a.vx;
          var rvy = c.vy - a.vy;
          var velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal > 0) continue;

          if (velAlongNormal < -115 && this.cb.onBounce) {
            this.cb.onBounce(Math.abs(velAlongNormal) / 480);
          }

          var e = Math.abs(velAlongNormal) < 35 ? 0 : RESTITUTION;
          var jImp = -(1 + e) * velAlongNormal / invMassSum;
          var ix = jImp * nx;
          var iy = jImp * ny;

          a.vx -= ix * invMassA;
          a.vy -= iy * invMassA;
          c.vx += ix * invMassC;
          c.vy += iy * invMassC;

          // Tangential friction & rolling torque so circles settle cleanly into gaps
          var tx = -ny;
          var ty = nx;
          var velAlongTangent = rvx * tx + rvy * ty;
          var jt = (-velAlongTangent / invMassSum) * 0.14;
          a.vx -= jt * tx * invMassA;
          a.vy -= jt * ty * invMassA;
          c.vx += jt * tx * invMassC;
          c.vy += jt * ty * invMassC;

          a.omega = clamp(a.omega - (velAlongTangent / a.r) * 0.04, -5, 5);
          c.omega = clamp(c.omega + (velAlongTangent / c.r) * 0.04, -5, 5);
        }
      }
    }

    // Remove merged bodies and process merge queue
    if (mergeQueue.length > 0) {
      var alive = [];
      for (var i = 0; i < bodies.length; i++) {
        if (!bodies[i].merged) alive.push(bodies[i]);
      }
      this.bodies = alive;

      for (var m = 0; m < mergeQueue.length; m++) {
        var ev = mergeQueue[m];
        if (ev.tier < SM.PLANETS.MAX_TIER) {
          var nextTier = ev.tier + 1;
          var nextDef = SM.PLANETS.get(nextTier);
          var spawned = this.spawnBody(
            nextTier,
            clamp(ev.x, nextDef.r, JAR_W - nextDef.r),
            clamp(ev.y, nextDef.r, JAR_H - nextDef.r),
            {
              vx: clamp(ev.vx, -120, 120),
              vy: Math.min(ev.vy, -70),
              scaleAnim: 0.45,
              cheerTimer: 0.9,
              age: 0.5
            }
          );
          if (this.cb.onMerge) {
            this.cb.onMerge(spawned, nextTier);
          }
        } else {
          // Two Suns -> Supernova shockwave!
          this._applyShockwave(ev.x, ev.y, 260, 420);
          if (this.cb.onSupernova) {
            this.cb.onSupernova(ev.x, ev.y);
          }
        }
      }
    }

    // Danger line check
    var anyDanger = false;
    for (var i = 0; i < this.bodies.length; i++) {
      var b = this.bodies[i];
      b.nervous = false;
      if (b.age > DROP_GRACE && b.y - b.r < DANGER_Y) {
        b.nervous = true;
        anyDanger = true;
      }
    }

    if (anyDanger) {
      this.dangerTimer += dt;
      if (this.dangerTimer >= DANGER_LIMIT && !this.gameOverFired) {
        this.gameOverFired = true;
        if (this.cb.onGameOver) {
          this.cb.onGameOver();
        }
      }
    } else {
      this.dangerTimer = Math.max(0, this.dangerTimer - dt * 2);
    }
  };

  PhysicsEngine.prototype._applyShockwave = function (sx, sy, radius, force) {
    for (var i = 0; i < this.bodies.length; i++) {
      var b = this.bodies[i];
      var dx = b.x - sx;
      var dy = b.y - sy;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > 1 && d < radius) {
        var factor = 1 - d / radius;
        b.vx += (dx / d) * force * factor;
        b.vy += ((dy / d) * force - 160) * factor;
      }
    }
  };

  PhysicsEngine.prototype.applyGravityShake = function () {
    for (var i = 0; i < this.bodies.length; i++) {
      var b = this.bodies[i];
      var side = (Math.random() - 0.5) * 340;
      var up = -(180 + Math.random() * 190);
      b.vx = clamp(b.vx + side, -380, 380);
      b.vy = clamp(b.vy + up, -420, 200);
      b.omega += (Math.random() - 0.5) * 4;
    }
  };

  PhysicsEngine.prototype.removeBodyById = function (id) {
    for (var i = 0; i < this.bodies.length; i++) {
      if (this.bodies[i].id === id) {
        var removed = this.bodies.splice(i, 1)[0];
        return removed;
      }
    }
    return null;
  };

  PhysicsEngine.prototype.evolveBodyById = function (id) {
    for (var i = 0; i < this.bodies.length; i++) {
      var b = this.bodies[i];
      if (b.id === id) {
        if (b.tier >= SM.PLANETS.MAX_TIER) {
          return { type: 'max' };
        }
        var oldX = b.x;
        var oldY = b.y;
        var nextTier = b.tier + 1;
        this.bodies.splice(i, 1);
        var nextDef = SM.PLANETS.get(nextTier);
        var spawned = this.spawnBody(
          nextTier,
          clamp(oldX, nextDef.r, JAR_W - nextDef.r),
          clamp(oldY, nextDef.r, JAR_H - nextDef.r),
          {
            vy: -75,
            scaleAnim: 0.45,
            cheerTimer: 0.9,
            age: 0.5
          }
        );
        return { type: 'evolved', body: spawned, tier: nextTier };
      }
    }
    return null;
  };

  PhysicsEngine.prototype.clearTopDangerBodies = function (count) {
    var n = count || 3;
    var sorted = this.bodies.slice().sort(function (a, b) {
      return (a.y - a.r) - (b.y - b.r);
    });
    var targets = sorted.slice(0, Math.min(n, sorted.length));
    var removed = [];
    for (var i = 0; i < targets.length; i++) {
      var r = this.removeBodyById(targets[i].id);
      if (r) removed.push(r);
    }
    this.dangerTimer = 0;
    this.gameOverFired = false;
    return removed;
  };

  PhysicsEngine.prototype.getLandingPreview = function (x, r) {
    var cx = clamp(x, r, JAR_W - r);
    var bestY = JAR_H - r;
    for (var i = 0; i < this.bodies.length; i++) {
      var b = this.bodies[i];
      var dx = cx - b.x;
      var sumR = r + b.r;
      if (Math.abs(dx) < sumR) {
        var dy = Math.sqrt(sumR * sumR - dx * dx);
        var contactY = b.y - dy;
        if (contactY < bestY && contactY >= SPAWN_Y) {
          bestY = contactY;
        }
      }
    }
    return bestY;
  };

  PhysicsEngine.prototype.hitTest = function (x, y) {
    for (var i = this.bodies.length - 1; i >= 0; i--) {
      var b = this.bodies[i];
      var dx = x - b.x;
      var dy = y - b.y;
      var pad = b.r < 26 ? 8 : 3;
      if (dx * dx + dy * dy <= (b.r + pad) * (b.r + pad)) {
        return b;
      }
    }
    return null;
  };

  SM.PhysicsConstants = {
    JAR_W: JAR_W,
    JAR_H: JAR_H,
    DANGER_Y: DANGER_Y,
    SPAWN_Y: SPAWN_Y,
    DANGER_LIMIT: DANGER_LIMIT
  };
  SM.PhysicsEngine = PhysicsEngine;
})(window);
