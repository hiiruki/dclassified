/** Frame time above this, held for SLOW_FOR, steps the drawing quality down. */
export const SLOW_MS = 20;
export const SLOW_FOR = 1000;
/** Frame time at or below this, held for HEADROOM_FOR, lets one step back up. */
export const HEADROOM_MS = 16.8;
export const HEADROOM_FOR = 5000;
/** Gaps longer than this are an idle map or a hidden tab, not a slow frame. */
export const IDLE_GAP = 250;
export const MAX_QUALITY = 4;
const FPS_EVERY = 500;
const WINDOW = 1000;

export type QualityDirection = 'down' | 'up' | 'reset';

export interface FrameGovernor {
	/** A frame was drawn at `now`, in milliseconds. */
	sample(now?: number): void;
	/** The map stopped drawing; FPS is unknown until the next frame. */
	idle(): void;
	/** Back to full quality and empty measurements. */
	reset(): void;
	level(): number;
	/** Automatic stepping; FPS is still measured when off. */
	setAuto(on: boolean): void;
	auto(): boolean;
}

export function createFrameGovernor(
	options: {
		onLevel?(level: number, direction: QualityDirection): void;
		onFps?(fps: number | null): void;
		auto?: boolean;
	} = {}
): FrameGovernor {
	let level = 0;
	let automatic = options.auto ?? true;
	let last: number | null = null;
	let frames: { at: number; ms: number }[] = [];
	let slowSince: number | null = null;
	let goodSince: number | null = null;
	let lastFps: number | null = null;
	let lastFpsAt = Number.NEGATIVE_INFINITY;

	function clear() {
		frames = [];
		slowSince = null;
		goodSince = null;
	}

	function reportFps(fps: number | null, now: number) {
		if (fps === lastFps) return;
		if (fps !== null && now - lastFpsAt < FPS_EVERY) return;
		lastFps = fps;
		lastFpsAt = now;
		options.onFps?.(fps);
	}

	function sample(at = performance.now()) {
		if (last === null) {
			last = at;
			return;
		}
		const delta = at - last;
		last = at;
		if (delta <= 0 || delta > IDLE_GAP) {
			clear();
			reportFps(null, at);
			return;
		}
		frames.push({ at, ms: delta });
		while (frames.length > 0 && at - (frames[0] as { at: number }).at > WINDOW) frames.shift();
		if (frames.length < 4) return;
		const average = frames.reduce((sum, frame) => sum + frame.ms, 0) / frames.length;
		reportFps(Math.round(1000 / average), at);
		if (!automatic) return;
		if (average > SLOW_MS) {
			goodSince = null;
			slowSince ??= at;
			if (at - slowSince >= SLOW_FOR && level < MAX_QUALITY) {
				level++;
				slowSince = null;
				goodSince = null;
				frames = [];
				options.onLevel?.(level, 'down');
			}
			return;
		}
		slowSince = null;
		if (average <= HEADROOM_MS) {
			goodSince ??= at;
			if (at - goodSince >= HEADROOM_FOR && level > 0) {
				level--;
				slowSince = null;
				goodSince = null;
				frames = [];
				options.onLevel?.(level, 'up');
			}
		} else {
			goodSince = null;
		}
	}

	function idle() {
		last = null;
		clear();
		if (lastFps !== null) {
			lastFps = null;
			lastFpsAt = Number.NEGATIVE_INFINITY;
			options.onFps?.(null);
		}
	}

	return {
		sample,
		idle,
		reset() {
			level = 0;
			last = null;
			clear();
			lastFps = null;
			lastFpsAt = Number.NEGATIVE_INFINITY;
			options.onLevel?.(0, 'reset');
			options.onFps?.(null);
		},
		level: () => level,
		setAuto(on) {
			automatic = on;
			clear();
		},
		auto: () => automatic
	};
}

/** Software rasterisers (SwiftShader, llvmpipe) make every frame slow and are not a quality signal. */
export function isSoftwareRenderer(gl: WebGL2RenderingContext | WebGLRenderingContext): boolean {
	try {
		const extension = gl.getExtension('WEBGL_debug_renderer_info');
		const name = extension
			? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)
			: gl.getParameter(gl.RENDERER);
		return typeof name === 'string' && /swiftshader|llvmpipe|software|basic render/i.test(name);
	} catch {
		return false;
	}
}
