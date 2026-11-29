// The physics core: verlet points joined by distance links, nothing else. A beam is two
// points and a stiff link; a block is four points with edge and diagonal links; a ball or
// wheel is one point with a collision radius; a rope is a chain of tension-only links.
// The solver is position-based: integrate, relax the links several times, then push points
// out of the ground and out of each other. No randomness, no wall clock — the same inputs
// always give the same motion, step for step. Links and circles hold their points by
// object reference, so removing a part never shifts another part's references.

import { AIR_DRAG, GRAVITY, GROUND_FRICTION, ROLL_FRICTION, SOLVER_PASSES } from './config.js';

// A link that only pulls: a rope goes slack instead of pushing its ends apart.
export const LINK_BEAM = 0;
export const LINK_ROPE = 1;

export const EVENT_BREAK = 1;
export const EVENT_HARD_HIT = 2;

function segmentClosest(px, py, seg) {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - seg.x1) * dx + (py - seg.y1) * dy) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return { x: seg.x1 + dx * t, y: seg.y1 + dy * t };
}

export function createPhysics() {
  const points = [];
  const links = [];
  const circles = [];
  // Solid rectangles (blocks): their edges push other points out along the outward
  // normal, away from the rectangle's centre, so a point that lands inside one is pushed
  // out the side it came from instead of deeper in.
  const solids = [];
  // Ground segments the points collide with; replaced per mode.
  let ground = [];

  function addPoint(x, y, opts = {}) {
    const point = {
      x, y, px: x, py: y,
      invMass: opts.fixed ? 0 : 1 / (opts.mass ?? 1),
      radius: opts.radius ?? 0,
      circle: null,
      // 1 while the point touched the ground on the last step (for friction and sound).
      grounded: false,
    };
    points.push(point);
    return point;
  }

  function addCircle(point, radius) {
    const circle = { point, radius };
    point.circle = circle;
    point.radius = radius;
    circles.push(circle);
    return circle;
  }

  function addLink(a, b, opts = {}) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const link = {
      a, b,
      rest: opts.rest ?? Math.hypot(dx, dy),
      kind: opts.kind ?? LINK_BEAM,
      // 0 = unbreakable; otherwise the strain (stretch / rest) that snaps it.
      breakStrain: opts.breakStrain ?? 0,
      // Stiffness per solver pass: 1 is a rigid rod.
      stiff: opts.stiff ?? 1,
      // How thick the link is as a collision surface: a beam is a plank, a rope is a line.
      radius: opts.radius ?? (opts.kind === LINK_ROPE ? 0 : 7),
    };
    links.push(link);
    return link;
  }

  function setGround(segments) {
    ground = segments;
  }

  // Register a solid rectangle: its four corner points and its four edge links. The
  // edges keep their link behaviour; they also gain an outward normal from the centre.
  function addSolid(corners, edges) {
    const solid = { corners, edges };
    for (const edge of edges) edge.solid = solid;
    solids.push(solid);
    return solid;
  }

  function removeSolid(solid) {
    if (!solid) return;
    for (const edge of solid.edges) delete edge.solid;
    const index = solids.indexOf(solid);
    if (index !== -1) solids.splice(index, 1);
  }

  function removeLink(link) {
    const index = links.indexOf(link);
    if (index !== -1) links.splice(index, 1);
  }

  function removePoint(point) {
    for (let i = links.length - 1; i >= 0; i -= 1) {
      if (links[i].a === point || links[i].b === point) links.splice(i, 1);
    }
    for (let i = circles.length - 1; i >= 0; i -= 1) {
      if (circles[i].point === point) circles.splice(i, 1);
    }
    const index = points.indexOf(point);
    if (index !== -1) points.splice(index, 1);
  }

  function integrate(dt) {
    const g = GRAVITY * dt * dt;
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      if (p.invMass === 0) continue;
      const vx = (p.x - p.px) * AIR_DRAG;
      const vy = (p.y - p.py) * AIR_DRAG;
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy + g;
      p.grounded = false;
    }
  }

  function solveLinks() {
    for (let pass = 0; pass < SOLVER_PASSES; pass += 1) {
      for (let i = 0; i < links.length; i += 1) {
        const link = links[i];
        const pa = link.a;
        const pb = link.b;
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const dist = Math.hypot(dx, dy);
        if (dist === 0) continue;
        const delta = dist - link.rest;
        // A rope only corrects when stretched; slack rope does nothing.
        if (link.kind === LINK_ROPE && delta <= 0) continue;
        const total = pa.invMass + pb.invMass;
        if (total === 0) continue;
        const corr = (delta / dist) * link.stiff;
        const wa = pa.invMass / total;
        const wb = pb.invMass / total;
        pa.x += dx * corr * wa;
        pa.y += dy * corr * wa;
        pb.x -= dx * corr * wb;
        pb.y -= dy * corr * wb;
      }
    }
  }

  function collideGround() {
    let hardHit = false;
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      if (p.invMass === 0) continue;
      // A bare joint still collides as a tiny point, or blocks would sink through the floor.
      const r = p.radius || 2;
      for (let s = 0; s < ground.length; s += 1) {
        const seg = ground[s];
        // A horizontal floor is a one-way surface: a point that crossed its line this
        // step, or one resting just under it (a block placed with its bottom a few pixels
        // below the line), is pushed back up to it. Closest-point pushing alone lets a
        // point that lands below the line tunnel straight through, since it is then
        // farther than its radius from the line. A point buried deep (a truss footing
        // 24 px under the yard) stays buried.
        if (seg.y1 === seg.y2) {
          const left = Math.min(seg.x1, seg.x2) - r;
          const right = Math.max(seg.x1, seg.x2) + r;
          const depth = p.y - seg.y1;
          if (p.x >= left && p.x <= right && p.y > seg.y1 - r && (p.py <= seg.y1 - r || depth <= 12)) {
            const vy = p.y - p.py;
            const vx = p.x - p.px;
            p.y = seg.y1 - r;
            // Rest on the floor: keep the sideways speed, lose the falling one. A push
            // that leaves the falling speed in place bounces the point back up again.
            p.py = p.y;
            const friction = p.circle ? ROLL_FRICTION : GROUND_FRICTION;
            p.px += vx * (1 - friction);
            p.grounded = true;
            if (vy > 9) hardHit = true;
            continue;
          }
        }
        const near = segmentClosest(p.x, p.y, seg);
        let dx = p.x - near.x;
        let dy = p.y - near.y;
        let dist = Math.hypot(dx, dy);
        if (dist >= r) continue;
        if (dist === 0) {
          dx = 0;
          dy = -1;
          dist = 1;
        }
        const push = r - dist;
        const nx = dx / dist;
        const ny = dy / dist;
        const vx = p.x - p.px;
        const vy = p.y - p.py;
        p.x += nx * push;
        p.y += ny * push;
        // Rest against the surface: keep the speed along it, lose the speed into it.
        const vn = vx * nx + vy * ny;
        const tx = vx - vn * nx;
        const ty = vy - vn * ny;
        p.px = p.x - tx;
        p.py = p.y - ty;
        // Friction: drag the previous position toward the current one sideways. Wheels
        // roll and keep their speed; sliding corners lose it fast.
        const friction = p.circle ? ROLL_FRICTION : GROUND_FRICTION;
        p.px += tx * (1 - friction);
        p.grounded = true;
        if (Math.abs(vy) > 9) hardHit = true;
      }
    }
    return hardHit;
  }

  // Circles rest on beams and blocks: push a round point out of every link segment it
  // overlaps, except the links that end at the point itself. The push is shared by inverse
  // mass between the point and the link's two ends, so a wrecking ball knocks a tower
  // over instead of bouncing off a wall that never feels it. Every point collides, not
  // just circles: block corners rest on the block below them, so a stack of blocks is a
  // stack instead of six blocks in one square.
  function collideLinks() {
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      if (p.invMass === 0) continue;
      // A bare joint collides as a 1 px point: a bigger radius would leave a visible gap
      // under every resting block and let a stacked tower lean on its soft contacts.
      const pr = p.radius || 1;
      for (let j = 0; j < links.length; j += 1) {
        const link = links[j];
        if (link.radius === 0 || link.a === p || link.b === p) continue;
        const solid = link.solid;
        if (solid && solid.corners.includes(p)) continue;
        const near = segmentClosest(p.x, p.y, { x1: link.a.x, y1: link.a.y, x2: link.b.x, y2: link.b.y });
        // Where along the segment the closest point sits: the signed-distance push of a
        // solid edge only means something while the point faces the edge itself. Past an
        // end, the point is beside the solid, not inside it, and the signed distance to
        // the end along the edge's normal is meaningless — it once shoved a ball 700 px
        // away. There the radial push below, with its true distance, is the right test.
        const dxSeg0 = link.b.x - link.a.x;
        const dySeg0 = link.b.y - link.a.y;
        const len20 = dxSeg0 * dxSeg0 + dySeg0 * dySeg0;
        const t0 = len20 === 0 ? 0 : ((p.x - link.a.x) * dxSeg0 + (p.y - link.a.y) * dySeg0) / len20;
        let nx;
        let ny;
        let push;
        // A point can only touch a solid while it is inside the solid's own box, grown by
        // its radius, AND close to that one edge: the box alone admits edges the point is
        // nowhere near, and the far bottom edge then shoves a point resting on the top
        // edge straight down again — the two pushes cancel and a stacked block sinks.
        // A point a little way inside the solid (12 px, like the ground clamp) still
        // gets pushed out along the nearest edge's normal, a few pixels a step.
        const segDist = Math.hypot(p.x - near.x, p.y - near.y);
        let inBox = false;
        let sMinX = 0, sMaxX = 0, sMinY = 0, sMaxY = 0;
        if (solid) {
          const reach = pr + link.radius;
          sMinX = Infinity; sMaxX = -Infinity; sMinY = Infinity; sMaxY = -Infinity;
          for (const c of solid.corners) {
            if (c.x < sMinX) sMinX = c.x;
            if (c.x > sMaxX) sMaxX = c.x;
            if (c.y < sMinY) sMinY = c.y;
            if (c.y > sMaxY) sMaxY = c.y;
          }
          inBox = p.x >= sMinX - reach && p.x <= sMaxX + reach && p.y >= sMinY - reach && p.y <= sMaxY + reach
            && segDist < pr + link.radius + 12;
        }
        if (inBox) {
          // A point at a corner touches two faces at once, and the side face's push is
          // spurious there: a block resting on top of another is shoved sideways by the
          // lower block's side edges, a few pixels a step, and the whole stack walks
          // across the yard. Only the face the point is actually facing pushes it — a
          // point above the solid is pushed by the top face, one beside it by a side
          // face, never both.
          const ex0 = link.b.x - link.a.x;
          const ey0 = link.b.y - link.a.y;
          if (Math.abs(ey0) > Math.abs(ex0) && (p.y < sMinY || p.y > sMaxY)) continue;
          if (Math.abs(ex0) > Math.abs(ey0) && (p.x < sMinX || p.x > sMaxX)) continue;
          // A solid edge pushes along its outward normal, away from the rectangle's
          // centre, so a point inside the rectangle is pushed out the side it came from.
          const cx = (solid.corners[0].x + solid.corners[1].x + solid.corners[2].x + solid.corners[3].x) / 4;
          const cy = (solid.corners[0].y + solid.corners[1].y + solid.corners[2].y + solid.corners[3].y) / 4;
          const ex = link.b.x - link.a.x;
          const ey = link.b.y - link.a.y;
          const elen = Math.hypot(ex, ey) || 1;
          nx = -ey / elen;
          ny = ex / elen;
          const mx = (link.a.x + link.b.x) / 2 - cx;
          const my = (link.a.y + link.b.y) / 2 - cy;
          if (mx * nx + my * ny < 0) {
            nx = -nx;
            ny = -ny;
          }
          const signed = (p.x - near.x) * nx + (p.y - near.y) * ny;
          push = pr + link.radius - signed;
          if (push <= 0) continue;
        } else {
          // A beam end is a rounded corner, not a spike: soften the push when the closest
          // point is an end, so a wheel rolls around a joint instead of stopping on it.
          const endSoft = t0 <= 0 || t0 >= 1 ? 0.6 : 1;
          let dx = p.x - near.x;
          let dy = p.y - near.y;
          let dist = Math.hypot(dx, dy);
          const min = pr + link.radius;
          if (dist >= min) continue;
          if (dist === 0) {
            dx = 0;
            dy = -1;
            dist = 1;
          }
          nx = dx / dist;
          ny = dy / dist;
          push = (min - dist) * endSoft;
        }
        const total = p.invMass + link.a.invMass + link.b.invMass;
        if (total === 0) continue;
        // Clamp each correction: a point that landed deep inside a solid is pushed out
        // a few pixels a step, over several steps. Correcting the whole penetration at
        // once feeds energy into the stiff links and the stack explodes.
        const limited = Math.min(push, 3);
        // A block is a rigid body: pushing one corner up and letting the solver hand
        // the push around leaves the other corners with a fresh upward speed every
        // step, and the block ratchets itself into the sky. So a corner of a block
        // moves its whole body with it, and the speed into the surface is taken off
        // every corner of that body, not just the one that touched. A beam joint or a
        // ball has no body to move, so it keeps the per-point push.
        const body = solids.find((s) => s.corners.includes(p));
        if (body) {
          // When two blocks touch, only the upper one moves: the lower block is the
          // support, and shoving its top corners down through its own bottom edge
          // squashes it flat against the floor instead of separating the two.
          if (link.solid && ny > 0) {
            const bcy = (body.corners[0].y + body.corners[1].y + body.corners[2].y + body.corners[3].y) / 4;
            const lcy = (link.solid.corners[0].y + link.solid.corners[1].y + link.solid.corners[2].y + link.solid.corners[3].y) / 4;
            if (bcy > lcy) continue;
          }
          for (const c of body.corners) {
            c.x += nx * limited;
            c.y += ny * limited;
          }
          for (const c of body.corners) {
            const cvx = c.x - c.px;
            const cvy = c.y - c.py;
            const cvn = cvx * nx + cvy * ny;
            const ctx0 = cvx - cvn * nx;
            const cty0 = cvy - cvn * ny;
            const grip = link.solid ? 0.5 : 0.005;
            // Only the speed into the surface is removed; a corner already moving away
            // keeps that speed, or a bounce is swallowed the same way a ball's is.
            const ctx = ctx0 * (1 - grip) + (cvn >= 0 ? cvn * nx : 0);
            const cty = cty0 * (1 - grip) + (cvn >= 0 ? cvn * ny : 0);
            c.px = c.x - ctx;
            c.py = c.y - cty;
            c.grounded = true;
          }
          continue;
        }
        const pvx = p.x - p.px;
        const pvy = p.y - p.py;
        // A bare joint takes the whole correction itself: its links would eat a shared
        // push (the solver hands half of it back down the block), so a shared push never
        // holds a stacked block up. A real circle shares with the link's ends.
        const share = p.radius > 0 ? p.invMass / total : 1;
        p.x += nx * limited * share;
        p.y += ny * limited * share;
        if (p.radius > 0) {
          // A real circle (a ball, a wheel) shoves what it hits: the push is shared with
          // the link's ends, so a wrecking ball knocks a tower over. A bare joint only
          // moves itself — sharing its push with the link's ends lets one contact pair
          // shove the next and the stack buckles.
          link.a.x -= nx * limited * (link.a.invMass / total);
          link.a.y -= ny * limited * (link.a.invMass / total);
          link.b.x -= nx * limited * (link.b.invMass / total);
          link.b.y -= ny * limited * (link.b.invMass / total);
        }
        // Rest against the surface: keep the speed along it, lose the speed into it. A
        // push that leaves the falling speed in place bounces the point back up again,
        // and a resting stack of blocks rolls itself apart on the bounce. A point already
        // moving away from the surface keeps that speed — removing it too would swallow
        // every bounce, and a wrecking ball would park against a tower it just hit.
        // Friction only ever damps the speed along the surface, never the speed away.
        const pvn = pvx * nx + pvy * ny;
        const tx0 = pvx - pvn * nx;
        const ty0 = pvy - pvn * ny;
        const grip = link.solid ? 0.5 : 0.005;
        const ptx = tx0 * (1 - grip) + (pvn >= 0 ? pvn * nx : 0);
        const pty = ty0 * (1 - grip) + (pvn >= 0 ? pvn * ny : 0);
        p.px = p.x - ptx;
        p.py = p.y - pty;
        // A fast ball does not just stop dead on a crate: it kicks the crate and bounces
        // off it. A resting contact keeps no bounce, but a hard hit hands the block a
        // velocity along the push and sends the ball back with a little of its speed.
        // Without the kick, a wrecking ball parks against a tower it should flatten.
        if (p.radius > 0 && link.solid && pvn < -2) {
          // The push direction (nx, ny) is the way the ball is shoved, away from the
          // block; the block itself is kicked the opposite way, into the tower.
          const kick = -pvn * 0.4;
          for (const c of link.solid.corners) {
            c.px += kick * nx;
            c.py += kick * ny;
          }
          p.px = p.x - (tx0 * (1 - grip) - pvn * 0.3 * nx);
          p.py = p.y - (ty0 * (1 - grip) - pvn * 0.3 * ny);
        }
        p.grounded = true;
      }
    }
  }

  function collideCircles() {
    for (let i = 0; i < circles.length; i += 1) {
      for (let j = i + 1; j < circles.length; j += 1) {
        const a = circles[i].point;
        const b = circles[j].point;
        const min = circles[i].radius + circles[j].radius;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist === 0 || dist >= min) continue;
        const total = a.invMass + b.invMass;
        if (total === 0) continue;
        const push = (min - dist) / dist;
        const wa = a.invMass / total;
        const wb = b.invMass / total;
        a.x -= dx * push * wa;
        a.y -= dy * push * wa;
        b.x += dx * push * wb;
        b.y += dy * push * wb;
      }
    }
  }

  function breakStrained() {
    let broke = false;
    for (let i = links.length - 1; i >= 0; i -= 1) {
      const link = links[i];
      if (link.breakStrain === 0) continue;
      const dist = Math.hypot(link.b.x - link.a.x, link.b.y - link.a.y);
      if ((dist - link.rest) / link.rest > link.breakStrain) {
        links.splice(i, 1);
        broke = true;
      }
    }
    return broke;
  }

  /** One fixed step. Returns EVENT_* flags for sounds and goal checks. */
  function step(dt) {
    let events = 0;
    integrate(dt);
    solveLinks();
    if (collideGround()) events |= EVENT_HARD_HIT;
    collideLinks();
    collideCircles();
    solveLinks();
    // The solver moves a point without moving its previous position, so a solver pass
    // after a contact hands the point a fresh falling speed: the contact pushed it up,
    // the solver pulls it back down, and the point ends the step sinking again. The
    // contacts therefore run last, so every point ends the step seated on its surface
    // with its speed into the surface removed. The links are left a hair stretched by
    // the seating push; the next step's first solver pass takes that up again.
    if (collideGround()) events |= EVENT_HARD_HIT;
    collideLinks();
    if (breakStrained()) events |= EVENT_BREAK;
    return events;
  }

  function clear() {
    points.length = 0;
    links.length = 0;
    circles.length = 0;
    solids.length = 0;
  }

  return { points, links, circles, solids, addPoint, addCircle, addLink, addSolid, removeSolid, setGround, removeLink, removePoint, step, clear };
}
