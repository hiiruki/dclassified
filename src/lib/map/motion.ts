import { type CameraUpdateTransformFunction, LngLat, type Map as MapLibreMap } from 'maplibre-gl';
import {
	autoPitch,
	createGlide,
	createTilt,
	easeOut,
	flightDuration,
	holdAnchor,
	orbitStep,
	planLeastZoom,
	planPose,
	planWorldZoom,
	pose,
	type View,
	worldZoom
} from './camera.ts';
import { createCameraLink, linkedCamera, linkedFlat, writeFlat } from './link.ts';
import type { SiteMap } from './types.ts';

/** Milliseconds a press of a zoom button takes. */
const ZOOM_STEP = 300;
/** Milliseconds the site takes to its new place when a panel opens or closes. */
const SHIFT = 200;
/** Milliseconds in which a second press belongs to the first. MapLibre waits as long for a double tap. */
const DOUBLE_CLICK = 500;
/** What takes the camera out of a movement, and what only ends a press */
const TAKING_EVENTS = ['mousedown', 'wheel', 'touchstart', 'keydown'];
const PRESS_ENDS = ['click', 'dblclick'];
/** Keys that do nothing to the map */
const PASSIVE_KEYS = ['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'Escape'];

/** A movement started here, as opposed to a gesture. */
interface Movement {
	/** `framed` leads to a place in the free part of the screen, `held` keeps the site there. */
	kind: 'plain' | 'framed' | 'held';
	/** Where it leads, before the pose */
	to: View;
	/** The zoom is that of a locked building, and follows its outline and the panels. */
	fitted: boolean;
	/** Share of the way that lies behind */
	progress: number;
	done?: (arrived: boolean) => void;
}

/**
 * Everything that moves the camera. Panels never change what the center of the map means: the
 * camera of MapLibre is always that of the whole container, so gestures and a closed panel need no
 * special care. A selected site is put in the free part of the screen by aiming beside it.
 */
export function createMotion(
	container: HTMLElement,
	reducedMotion: boolean,
	initialFlat = false,
	onFlatChange?: (on: boolean) => void
) {
	const tilt = createTilt();
	const link = createCameraLink();
	let flat = initialFlat;
	let map: MapLibreMap;

	/** Screen point the running gesture keeps in place, in pixels from the center. */
	let anchor: { x: number; y: number } | null = null;
	let moving = false;
	let movement: Movement | null = null;
	/** Where the free part of the screen has its center, in pixels from the center of the screen. */
	const shiftX = createGlide(0);
	const shiftY = createGlide(0);
	/** Added to the zoom of a flight whose target changed on the way. */
	const trim = createGlide(0);
	/** The view as asked for, before the pose, of the last frame. */
	let asked: View | null = null;
	/** The site the camera is on. Null as soon as the visitor moves it. */
	let held: {
		center: View['center'];
		zoom: ReturnType<typeof createGlide>;
		bearing: number;
		pitch: number;
		/** Nobody chose another zoom since. */
		fitted: boolean;
	} | null = null;

	/** Counts movements of any origin, to tell whether something moved the camera since. */
	let moves = 0;
	/** While the WebGL context is lost, MapLibre moves the camera without anybody asking. */
	let frozen = false;

	const time = (ms: number) => (reducedMotion ? 0 : ms);

	/** The zoom that shows the whole globe, or all of the flat map. */
	function wholeWorld(latitude: number): number {
		const { clientWidth: width, clientHeight: height } = container;
		return flat ? planWorldZoom(width, height) : worldZoom(width, height, latitude);
	}
	const withinZoom = (zoom: number): number => {
		const least = flat ? planLeastZoom(container.clientHeight) : map.getMinZoom();
		return Math.min(map.getMaxZoom(), Math.max(least, zoom));
	};

	/** @param settled where a running correction of the zoom ends */
	function heldView(
		{ center, zoom, bearing, pitch }: NonNullable<typeof held>,
		settled = false
	): View {
		const now = settled ? zoom.target() : zoom.now();
		if (flat) return { center, zoom: now, bearing: 0, pitch: 0 };
		return {
			center,
			zoom: now,
			bearing,
			pitch: now < 10 ? Math.min(pitch, autoPitch(now)) : pitch
		};
	}

	function posed(view: View, share: number): ReturnType<CameraUpdateTransformFunction> {
		const shift = { x: shiftX.now() * share, y: shiftY.now() * share };
		if (flat) {
			const next = planPose(view, shift);
			return {
				center: new LngLat(next.center.lng, next.center.lat),
				zoom: next.zoom,
				bearing: 0,
				pitch: 0
			};
		}
		const { center, zoom, pitch } = pose(view, shift, container.clientHeight);
		return { center: new LngLat(center.lng, center.lat), zoom, bearing: view.bearing, pitch };
	}

	const transform: CameraUpdateTransformFunction = (next) => {
		moving = true;
		// Nothing here asked for this change, so it is a gesture: the visitor has the camera.
		if (!movement && !frozen) {
			held = null;
			moves++;
		}
		if (held && movement?.kind === 'held') return posed(heldView(held), 1);
		const zoom = next.zoom + trim.now();
		if (flat) {
			asked = { center: next.center, zoom, bearing: 0, pitch: 0 };
			if (movement?.kind === 'framed') return posed(asked, easeOut(movement.progress));
			return { center: next.center, zoom, bearing: 0, pitch: 0 };
		}
		const pitch = tilt.draw(next.pitch, zoom);
		asked = { center: next.center, zoom, bearing: next.bearing, pitch };
		if (movement?.kind === 'framed') return posed(asked, easeOut(movement.progress));
		if (!anchor || pitch === next.pitch) return { zoom, pitch };
		// The gesture solved its center for the pitch it knows, not for the one drawn.
		const center = holdAnchor(
			anchor,
			{ ...asked, height: container.clientHeight },
			next.pitch,
			pitch
		);
		return { center: new LngLat(center.lng, center.lat), zoom, pitch };
	};

	const actual = (): View => ({
		center: map.getCenter().wrap(),
		zoom: map.getZoom(),
		bearing: map.getBearing(),
		pitch: map.getPitch()
	});
	/** What a link says: where the site is, not how the panels of this screen pushed it aside. */
	const linkedView = (settled: boolean) => (held ? heldView(held, settled) : actual());
	const writeLink = (now = false) => link.write(linkedView(true), now);

	function settle() {
		moving = false;
		anchor = null;
		trim.to(0, 0);
		const ended = movement;
		movement = null;
		if (ended && ended.kind !== 'plain') tilt.adopt(map.getPitch(), map.getZoom());
		else tilt.settle(map.getPitch());
		ended?.done?.(ended.progress === 1);
	}

	/** Lets MapLibre ask for frames; what they show comes from `held`. */
	function animate(duration: number, options: { tick?: () => void; done?: () => void } = {}) {
		const started: Movement = {
			kind: 'held',
			to: actual(),
			fitted: false,
			progress: 0,
			...options
		};
		movement = started;
		moves++;
		let frames = 0;
		map.easeTo({
			// Any change will do, it is never drawn.
			bearing: map.getBearing() + 90,
			duration,
			essential: true,
			easing(t) {
				started.progress = t;
				options.tick?.();
				frames++;
				return t === 1 ? 1 : (frames % 1000) / 1000;
			}
		});
	}

	/** Brings the held site to where it belongs by now. */
	function adjust() {
		// A turn without an end picks it up by itself.
		if (!held || isTurning()) return;
		const left = Math.max(...[shiftX, shiftY, held.zoom].map((glide) => glide.left()));
		map.stop();
		animate(left);
	}

	const isTurning = () => movement?.kind === 'held' && movement.done !== undefined;

	function fly(
		to: { center?: [number, number]; zoom: number; bearing?: number; pitch?: number },
		{
			duration,
			framed = false,
			fitted = false,
			done
		}: {
			duration?: number;
			framed?: boolean;
			fitted?: boolean;
			done?: (arrived: boolean) => void;
		} = {}
	) {
		map.stop();
		held = null;
		const from = actual();
		const zoom = withinZoom(to.zoom);
		const [lng, lat] = to.center ?? [from.center.lng, from.center.lat];
		anchor = null;
		const target = {
			...to,
			center: { lng, lat },
			zoom,
			bearing: flat ? 0 : (to.bearing ?? from.bearing),
			pitch: flat ? 0 : (to.pitch ?? (tilt.isManual() ? from.pitch : autoPitch(zoom)))
		};
		const started: Movement = {
			kind: framed ? 'framed' : 'plain',
			to: target,
			fitted,
			progress: reducedMotion ? 1 : 0,
			done
		};
		movement = started;
		moves++;
		if (reducedMotion) {
			link.write(started.to, true);
			map.jumpTo(target);
			return;
		}
		map.flyTo({
			...target,
			duration: duration ?? flightDuration(from, target),
			easing(t) {
				started.progress = t;
				return easeOut(t);
			}
		});
		// It takes seconds: a reload or a copied link in the meantime has to open where it leads.
		if (duration === undefined) link.write(started.to, true);
	}

	/** Where the last press of a zoom button leads. */
	let step: Movement | null = null;

	const anchorAt = (x: number, y: number) => {
		const box = container.getBoundingClientRect();
		anchor = { x: x - box.left - box.width / 2, y: y - box.top - box.height / 2 };
	};
	const onPointer = (event: MouseEvent) => {
		if (!moving) anchorAt(event.clientX, event.clientY);
	};
	const onTouch = ({ touches: [a, b] }: TouchEvent) => {
		if (a && b) anchorAt((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
		else if (a && !moving) anchorAt(a.clientX, a.clientY);
	};
	const onKey = () => {
		if (!moving) anchor = null;
	};
	/** The last press that chose something. */
	let pressed: { clientX: number; clientY: number; time: number } | null = null;
	/** The second half of a double click on it. */
	function isRepeated(event: Event) {
		const press = 'touches' in event ? (event as TouchEvent).touches[0] : (event as MouseEvent);
		return (
			pressed !== null &&
			press?.clientX !== undefined &&
			performance.now() - pressed.time < DOUBLE_CLICK &&
			Math.hypot(press.clientX - pressed.clientX, press.clientY - pressed.clientY) < 30
		);
	}
	const takeOver = (event: Event) => {
		// It would stop the flight that the first half started, and zoom in from there.
		if (isRepeated(event)) {
			event.stopPropagation();
			return;
		}
		// Whoever touches the map has the camera.
		const passive = event instanceof KeyboardEvent && PASSIVE_KEYS.includes(event.key);
		if (movement && !passive && !PRESS_ENDS.includes(event.type)) map.stop();
	};
	/** Ends a movement that another one follows. Where it stopped would overwrite a new address. */
	let cutting = false;
	function cut() {
		cutting = true;
		map.stop();
		cutting = false;
	}
	const onHash = ({ newURL }: HashChangeEvent) => {
		const hash = new URL(newURL).hash;
		const view = linkedCamera(hash);
		const nextFlat = linkedFlat(hash);
		if (nextFlat !== flat) {
			if (view) {
				cut();
				held = null;
			}
			setFlat(nextFlat, { write: false, restore: !view, camera: !view });
		}
		if (!view) return;
		cut();
		held = null;
		const target = nextFlat ? { ...view, bearing: 0, pitch: 0 } : view;
		tilt.adopt(target.pitch, target.zoom);
		map.jumpTo(target);
	};

	/** Goes to the flat map, without tilt and rotation, or back to the globe and its automatic tilt. */
	function setFlat(
		on: boolean,
		{
			write = true,
			restore = true,
			camera = true
		}: { write?: boolean; restore?: boolean; camera?: boolean } = {}
	) {
		if (flat === on) return;
		// A view of the whole world stays one. Each of the two maps has its own zoom for that.
		const { lat } = map.getCenter();
		const whole = map.getZoom() <= wholeWorld(lat) + 0.5;
		flat = on;
		const zoom = whole ? wholeWorld(lat) : map.getZoom();
		if (write) writeFlat(on);
		onFlatChange?.(on);
		if (!camera) {
			if (on) tilt.reset();
			return;
		}
		if (on) {
			tilt.reset();
			if (held) {
				held = { ...held, bearing: 0, pitch: 0 };
				adjust();
				if (write) writeLink(true);
			} else if (movement && movement.kind !== 'held') {
				movement.to = { ...movement.to, bearing: 0, pitch: 0 };
			} else {
				map.jumpTo({ zoom, pitch: 0, bearing: 0 });
				if (write) writeLink(true);
			}
			return;
		}
		if (held) {
			const zoom = held.zoom.target();
			const pitch = autoPitch(zoom);
			held = { ...held, bearing: 0, pitch };
			tilt.adopt(pitch, zoom);
			adjust();
			if (write) writeLink();
		} else if (movement && movement.kind !== 'held') {
			const zoom = movement.to.zoom;
			const pitch = autoPitch(zoom);
			tilt.adopt(pitch, zoom);
			movement.to = { ...movement.to, bearing: 0, pitch };
		} else if (!movement && restore) {
			const pitch = autoPitch(zoom);
			tilt.adopt(pitch, zoom);
			map.easeTo({ zoom, pitch, duration: reducedMotion ? 0 : 350 });
			if (write) writeLink();
		}
	}

	return {
		transform,
		attach(created: MapLibreMap) {
			map = created;
			settle();
			map.on('moveend', () => {
				settle();
				if (!cutting) writeLink();
			});
			const surface = map.getCanvasContainer();
			// Before MapLibre sees it.
			for (const type of [...TAKING_EVENTS, ...PRESS_ENDS]) {
				surface.addEventListener(type, takeOver, { capture: true, passive: true });
			}
			// After MapLibre: a movement it interrupts has already ended here.
			surface.addEventListener('mousedown', onPointer);
			surface.addEventListener('wheel', onPointer, { passive: true });
			surface.addEventListener('touchstart', onTouch, { passive: true });
			surface.addEventListener('touchmove', onTouch, { passive: true });
			surface.addEventListener('keydown', onKey);
			addEventListener('hashchange', onHash);
		},
		fly,
		/** A step, not a flight: quick. Pressed again while moving, it counts from where that ends. */
		zoomBy(by: number) {
			if (held) {
				const zoom = held.zoom.target() + by;
				map.stop();
				held.zoom.to(withinZoom(zoom), time(ZOOM_STEP));
				held.fitted = false;
				adjust();
				return;
			}
			const from = step && step === movement ? step.to.zoom : map.getZoom();
			fly({ zoom: from + by }, { duration: ZOOM_STEP });
			step = movement;
		},
		moves: () => moves,
		/** A press chose something. */
		pressed({ clientX, clientY }: MouseEvent) {
			pressed = { clientX, clientY, time: performance.now() };
		},
		freeze(on: boolean) {
			frozen = on;
		},
		setFlat,
		wholeWorld,
		isTilted: () => tilt.isManual(),
		stop: () => map.stop(),
		cut,

		/** Flies to a site, which is held there on arrival. */
		approach(
			{ center, zoom, bearing }: { center: [number, number]; zoom: number; bearing?: number },
			{ fitted = false, done }: { fitted?: boolean; done?: (arrived: boolean) => void } = {}
		) {
			const [lng, lat] = center;
			fly(
				// The automatic pitch gets there by itself.
				{
					center,
					zoom,
					...(bearing === undefined ? {} : { bearing }),
					...(tilt.isManual() ? { pitch: autoPitch(zoom) } : {})
				},
				{
					framed: true,
					fitted,
					done(arrived) {
						if (arrived && asked) {
							// Not `trim`, which is back at zero.
							const glide = createGlide(asked.zoom);
							held = { ...asked, center: { lng, lat }, zoom: glide, fitted };
						}
						done?.(arrived);
					}
				}
			);
		},
		/** The camera cannot leave yet, but the address already says where it will go. */
		promise([lng, lat]: [number, number], zoom: number) {
			const pitch = autoPitch(zoom);
			link.write({ center: { lng, lat }, zoom, bearing: map.getBearing(), pitch }, true);
		},
		/** The camera of now, or where a flight leads. */
		saveLink() {
			if (movement && movement.kind !== 'held') link.write(movement.to, true);
			else writeLink(true);
		},
		/** In the terms of a link */
		view: () => linkedView(false),
		/** In the terms of the screen */
		actual,
		isFlying: () => movement !== null && movement.kind !== 'held',
		/** Holds a site that a link put in the center. */
		hold([lng, lat]: [number, number]) {
			const at = map.project([lng, lat]);
			const off = Math.hypot(at.x - container.clientWidth / 2, at.y - container.clientHeight / 2);
			if (off > 3) return;
			const { zoom, ...view } = actual();
			held = { ...view, center: { lng, lat }, zoom: createGlide(zoom), fitted: false };
			adjust();
		},
		isHeld: () => held !== null,
		isFitted: () => held?.fitted ?? false,
		letGo() {
			held = null;
		},
		/** Turns around the held site until something interrupts it. */
		turn(done: () => void) {
			let last = performance.now();
			// One movement without an end, so nothing is written to the address until it is stopped.
			animate(Number.POSITIVE_INFINITY, {
				done,
				tick() {
					const now = performance.now();
					if (held)
						held.bearing = LngLat.convert([held.bearing + orbitStep(last, now), 0]).wrap().lng;
					last = now;
				}
			});
		},
		/** Another zoom for the site, on the way to it or while it is held. */
		refit(zoom: number, duration: number) {
			if (!Number.isFinite(zoom)) return;
			if (movement?.kind === 'framed') {
				if (!movement.fitted || zoom === movement.to.zoom) return;
				trim.to(trim.target() + zoom - movement.to.zoom, time(duration));
				movement.to = { ...movement.to, zoom };
				link.write(movement.to, true);
			} else if (held?.fitted && zoom !== held.zoom.target()) {
				held.zoom.to(zoom, time(duration));
				adjust();
			}
		},
		inset({ top, right, bottom, left }: Parameters<SiteMap['inset']>[0]) {
			const x = (left - right) / 2;
			const y = (top - bottom) / 2;
			if (!Number.isFinite(x + y) || (x === shiftX.target() && y === shiftY.target())) return;
			const duration = held || movement?.kind === 'framed' ? time(SHIFT) : 0;
			shiftX.to(x, duration);
			shiftY.to(y, duration);
			adjust();
		},
		/** The container has another size. */
		reframe: adjust,
		remove() {
			link.remove();
			removeEventListener('hashchange', onHash);
		}
	};
}
export type Motion = ReturnType<typeof createMotion>;
