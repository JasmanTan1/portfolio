import * as THREE from '../vendor/three.module.js';
import { animal, bake, buildPart, floorSize, poseOpenPart } from './kit.js';
import { ANGLES, TURN, cameraBasis, during, eligible, forcedPerspective, itemVisible } from './clues.js';

const VIEW_HEIGHT = 7.8;
const MIN_HIT_RADIUS = 22;
const wrapAngle = index => (index % ANGLES + ANGLES) % ANGLES;
const vector = point => new THREE.Vector3(...point);
const home = new THREE.Vector3(0, .61, 0);

function lights(scene, portrait = false) {
  scene.add(new THREE.HemisphereLight(0xffe9c7, 0x948aad, portrait ? 2.0 : 1.65));
  const warm = new THREE.DirectionalLight(0xffd5a5, portrait ? 2.0 : 2.2);
  warm.position.set(3, 8, 5);
  const moon = new THREE.DirectionalLight(0xb2c9ee, 1.2);
  moon.position.set(-5, 5, -6);
  scene.add(warm, moon);
}

export class Diorama {
  constructor(canvas, handlers, glows) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.glows = glows;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = .95;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 55);
    this.ray = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.target = home.clone();
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this.portraits = new Map();
    this.angle = 0;
    this.yaw = 0;
    this.frame = 0;
    this.render = this.render.bind(this);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.bindInput();
  }

  load(room, clues, minutes) {
    this.scene?.traverse(object => {
      object.geometry?.dispose();
      object.userData.shimmer?.dispose();
    });
    this.scene = new THREE.Scene();
    lights(this.scene);
    this.floorSize = { ...floorSize, ...room.find(item => item.part === 'floor')?.options };
    this.items = new Map();
    this.clues = [];
    this.glows?.replaceChildren();
    this.opening = new Set();
    this.minutes = minutes;
    this.visitedStops = new Set([minutes]);
    this.angle = 0;
    this.yaw = 0;
    this.focus = null;
    this.gesture = null;
    this.transition = null;

    for (const item of room) {
      const { object, panels, inspect } = buildPart(item);
      this.scene.add(object);
      this.items.set(item.id, {
        ...item, object, panels, inspect, isOpen: Boolean(item.initiallyOpen),
        openAmount: Number(Boolean(item.initiallyOpen)),
        anchors: inspect ? inspect.anchors.map(vector) : [],
      });
      object.userData.item = item.id;
    }

    for (const clue of clues) {
      const visual = this.items.get(clue.visual);
      const object = clue.alignment ? forcedPerspective(clue.alignment) : visual?.object;
      if (clue.alignment) this.scene.add(object);
      const anchors = (clue.anchors ?? [clue.alignment.origin]).map(vector);
      const small = clue.tiny || ['crumbs', 'jamPrints', 'whisker'].includes(visual?.part);
      const glow = this.glows && small && !clue.alignment ? document.createElement('span') : null;
      if (glow) {
        glow.className = 'clue-glow';
        glow.hidden = true;
        this.glows.append(glow);
      }
      this.clues.push({
        ...clue, object, isClue: true, anchors, glow,
        // A whole piece of furniture can carry a detail without being its tap target.
        anchorOnly: Boolean(visual?.inspect || visual?.part === 'wall'),
      });
    }

    this.castables = [...this.items.values()].filter(item => item.solid !== false).map(item => item.object);
    this.canvas.dataset.angle = '0';
    this.canvas.dataset.minute = minutes;
    this.canvas.dataset.focus = '';
    this.canvas.dataset.settled = 'false';
    this.moveCamera(0, home, 1);
    this.resize();
  }

  portrait(id) {
    if (this.portraits.has(id)) return this.portraits.get(id);

    const scene = new THREE.Scene();
    lights(scene, true);
    const figure = new THREE.Group();
    animal(figure, id, { portrait: true });
    const model = bake(figure);
    scene.add(model);
    const center = id === 'rabbit' ? 1.19 : id === 'hedgehog' ? .79 : .99;
    const size = id === 'rabbit' ? .81 : .67;
    const camera = new THREE.OrthographicCamera(-size, size, size, -size, .1, 12);
    camera.position.set(1.25, center + .35, 4);
    camera.lookAt(0, center, 0);
    const ratio = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(144, 144, false);
    this.renderer.render(scene, camera);
    const url = this.canvas.toDataURL();
    this.portraits.set(id, url);
    model.geometry.dispose();
    this.renderer.setPixelRatio(ratio);
    this.resize();
    return url;
  }

  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.aspect = width / height;
    this.updateProjection();
    this.requestRender();
  }

  updateProjection() {
    if (!this.aspect) return;
    const { width, depth } = this.floorSize ?? floorSize;
    const footprint = width * Math.abs(Math.cos(this.yaw)) + depth * Math.abs(Math.sin(this.yaw));
    const halfWidth = Math.max(footprint + 1.1, VIEW_HEIGHT * this.aspect) / 2;
    const halfHeight = halfWidth / this.aspect;
    Object.assign(this.camera, { left: -halfWidth, right: halfWidth, top: halfHeight, bottom: -halfHeight });
    this.camera.updateProjectionMatrix();
  }

  moveCamera(yaw, target, zoom) {
    this.target.copy(target);
    this.yaw = yaw;
    const { out } = cameraBasis(yaw);
    this.camera.position.copy(target).addScaledVector(out, 18);
    this.camera.lookAt(target);
    this.camera.zoom = zoom;
    this.updateProjection();
    this.camera.updateMatrixWorld();
    this.requestRender();
  }

  glide(yaw = this.yaw, target = home, zoom = 1, duration = 350, discovered = false) {
    this.canvas.dataset.settled = 'false';
    if (this.reducedMotion.matches) {
      this.transition = null;
      this.moveCamera(yaw, target, zoom);
      return;
    }
    this.transition = {
      start: performance.now(), duration,
      fromYaw: this.yaw, yaw, fromTarget: this.target.clone(), target,
      fromZoom: this.camera.zoom, zoom, discovered,
    };
    this.requestRender();
  }

  turn(step) {
    if (!this.scene) return;
    const next = this.angle + step;
    this.focusOn(null, false);
    this.angle = wrapAngle(next);
    this.canvas.dataset.angle = this.angle;
    const yaw = this.angle * TURN;
    const nearest = yaw + Math.round((this.yaw - yaw) / (2 * Math.PI)) * 2 * Math.PI;
    this.glide(nearest, home, 1, 320);
    this.handlers.turn(this.angle);
  }

  setTime(minutes) {
    this.minutes = minutes;
    this.visitedStops.add(minutes);
    this.canvas.dataset.minute = minutes;
    this.canvas.dataset.settled = 'false';
    if (this.focus) {
      const visual = this.items.get(this.focus.visual);
      if (!eligible(this.focus, this.angle, minutes) || !during(minutes, visual?.time)) this.focusOn(null);
    }
    this.requestRender();
  }

  focusOn(entry, move = true) {
    if (entry === this.focus) return;
    this.focus = entry;
    this.canvas.dataset.focus = entry?.id ?? '';
    const discovered = this.handlers.inspect(entry);
    if (move) {
      let target = home;
      const zoom = entry?.zoom ?? entry?.inspect?.zoom ?? (entry ? 2.35 : 1);
      if (entry) {
        const point = entry.focus ?? entry.inspect?.focus;
        target = point ? vector(point) : entry.anchors[0].clone();
        target.addScaledVector(cameraBasis(this.yaw).up, -.44);
      }
      this.glide(this.yaw, target, zoom, discovered ? 450 : 350, discovered);
    }
  }

  activate(entry) {
    if (entry?.panels?.length) {
      entry.isOpen = !entry.isOpen;
      entry.motion = { from: entry.openAmount, start: performance.now() };
      this.opening.add(entry);
      this.requestRender();
      if (entry === this.focus) {
        this.handlers.inspect(entry);
        return;
      }
    }
    this.focusOn(entry);
  }

  bindInput() {
    const canvas = this.canvas;
    canvas.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || !this.scene) return;
      this.gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', event => {
      const gesture = this.gesture;
      if (!gesture || event.pointerId !== gesture.id || this.focus || this.transition) return;
      const dx = event.clientX - gesture.x;
      if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(event.clientY - gesture.y)) return;
      this.moveCamera(this.angle * TURN - THREE.MathUtils.clamp(dx / 235, -.33, .33), home, 1);
      gesture.preview = true;
    });

    const finish = (event, canceled = false) => {
      const gesture = this.gesture;
      if (!gesture || event.pointerId !== gesture.id) return;
      this.gesture = null;
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      if (!canceled && Math.abs(dx) >= 34 && Math.abs(dx) > Math.abs(dy)) this.turn(dx < 0 ? 1 : -1);
      else if (gesture.preview) {
        const yaw = this.angle * TURN;
        this.glide(yaw, home, 1, 200);
      } else if (!canceled && Math.hypot(dx, dy) < 12 && !this.transition) {
        this.activate(this.pick(event.clientX, event.clientY));
      }
    };

    canvas.addEventListener('pointerup', event => finish(event));
    canvas.addEventListener('pointercancel', event => finish(event, true));
    canvas.addEventListener('lostpointercapture', event => finish(event, true));
    // A room tap can reveal a turn button under the finger as it restores the
    // wide view. The pointer handler has already handled that tap.
    canvas.addEventListener('touchend', event => {
      if (event.cancelable) event.preventDefault();
    }, { passive: false });
    canvas.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      this.turn(event.key === 'ArrowRight' ? 1 : -1);
    });
  }

  requestRender() {
    if (!this.frame) this.frame = requestAnimationFrame(this.render);
  }

  render(now) {
    this.frame = 0;
    if (!this.scene) return;
    const moving = this.transition;
    if (moving) {
      const t = THREE.MathUtils.clamp((now - moving.start) / moving.duration, 0, 1);
      const ease = t * t * (3 - 2 * t);
      const zoomEase = moving.discovered
        ? ease + .25 * t * t * Math.sin(Math.PI * t)
        : ease;
      if (t === 1) this.transition = null;
      this.moveCamera(
        THREE.MathUtils.lerp(moving.fromYaw, moving.yaw, ease),
        moving.fromTarget.clone().lerp(moving.target, ease),
        THREE.MathUtils.lerp(moving.fromZoom, moving.zoom, zoomEase),
      );
    }
    const dir = cameraBasis(this.yaw).out;
    for (const item of this.items.values()) {
      item.object.visible = itemVisible(item, dir, this.minutes);
    }
    for (const item of this.opening) {
      const t = this.reducedMotion.matches ? 1 : THREE.MathUtils.clamp((now - item.motion.start) / 270, 0, 1);
      item.openAmount = THREE.MathUtils.lerp(item.motion.from, Number(item.isOpen), t * t * (3 - 2 * t));
      for (const panel of item.panels) poseOpenPart(panel, item.openAmount);
      if (t === 1) this.opening.delete(item);
    }
    this.scene.updateMatrixWorld(true);

    const aligned = !this.transition && !this.gesture?.preview;
    let shimmer = false;
    const visible = [];
    for (const clue of this.clues) {
      const visual = this.items.get(clue.visual);
      const cover = this.items.get(clue.requiresOpen);
      const allowed = eligible(clue, this.angle, this.minutes) &&
        (!clue.requiresOpen || (cover?.object.visible && cover.openAmount === 1)) &&
        (clue.alignment ? aligned : (visual?.object.visible ?? true));
      const replayed = clue.replayStops?.every(minute => this.visitedStops.has(minute)) ?? true;
      clue.visibleAnchors = allowed && replayed
        ? clue.anchors.filter(point => !this.isOccluded(point, clue.occludedBy))
        : [];
      if (clue.visibleAnchors.length) visible.push(clue.id);
      if (clue.glow) {
        const point = this.camera.zoom >= 1.35 && this.focus !== clue
          ? clue.visibleAnchors.find(p => this.projectAnchor(p)) : null;
        clue.glow.hidden = !point;
        if (point) {
          const projected = this.projectAnchor(point);
          clue.glow.style.left = `${(projected.x + 1) * 50}%`;
          clue.glow.style.top = `${(1 - projected.y) * 50}%`;
        }
      }
      if (clue.alignment) {
        clue.object.visible = during(this.minutes, clue.time);
        const noticedAngle = clue.visibleAnchors.length > 0;
        const intensity = this.reducedMotion.matches ? .28 : .33 + .20 * Math.sin(now / 350);
        clue.object.userData.shimmer.emissiveIntensity = noticedAngle ? intensity : 0;
        shimmer ||= noticedAngle && !this.reducedMotion.matches;
      }
    }

    this.visibleSolids = this.castables.filter(object => object.visible);
    this.canvas.dataset.visibleClues = visible.join(' ');
    this.canvas.dataset.openObjects = [...this.items.values()].filter(item => item.openAmount === 1).map(item => item.id).join(' ');
    this.canvas.dataset.settled = String(!this.transition && !this.gesture?.preview);
    this.renderer.render(this.scene, this.camera);
    if (shimmer || this.opening.size) this.requestRender();
  }

  projectAnchor(point) {
    const p = point.clone().project(this.camera);
    if (Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && Math.abs(p.z) <= 1) return p;
  }

  isOccluded(point, blockers = []) {
    if (!blockers.length) return false;
    const projected = point.clone().project(this.camera);
    this.pointer.set(projected.x, projected.y);
    this.ray.setFromCamera(this.pointer, this.camera);
    const depth = this.ray.ray.origin.distanceTo(point) - .035;
    return blockers.some(id => {
      const object = this.items.get(id)?.object;
      return object?.visible && this.ray.intersectObject(object, true).some(hit => hit.distance < depth);
    });
  }

  pick(x, y) {
    if (this.canvas.dataset.settled !== 'true') return null;
    const bounds = this.canvas.getBoundingClientRect();
    const px = x - bounds.x;
    const py = y - bounds.y;
    this.pointer.set(px / bounds.width * 2 - 1, 1 - py / bounds.height * 2);
    this.ray.setFromCamera(this.pointer, this.camera);
    const front = this.ray.intersectObjects(this.visibleSolids)[0];

    const near = entries => {
      let closest = MIN_HIT_RADIUS;
      let picked = null;
      for (const [entry, points] of entries) {
        for (const point of points) {
          const p = this.projectAnchor(point);
          if (!p) continue;
          const distance = Math.hypot(px - (p.x + 1) * bounds.width / 2, py - (1 - p.y) * bounds.height / 2);
          if (distance <= closest) {
            closest = distance;
            picked = entry;
          }
        }
      }
      return picked;
    };
    const clues = this.clues.filter(clue => clue.visibleAnchors.length);
    const direct = clues.find(clue => {
      if (clue.anchorOnly || !clue.object?.visible) return false;
      const hit = this.ray.intersectObject(clue.object, true)[0];
      return hit && (!front || hit.distance <= front.distance + .035);
    });
    if (direct) return direct;
    const generous = near(clues.map(clue => [clue, clue.visibleAnchors]));
    if (generous) return generous;

    const items = [...this.items.values()].filter(item => item.inspect && item.object.visible);
    const frontItem = front?.object.userData.item ?? front?.object.parent?.userData.item;
    const exact = items.find(item => item.id === frontItem);
    if (exact) return exact;
    return near(items.map(item => [item, item.anchors.filter(point => !this.isOccluded(point, item.inspect.occludedBy))]));
  }
}
