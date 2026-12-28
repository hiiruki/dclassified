/** Milliseconds between two reports */
const PAUSE = 100;

/**
 * Calls something at once, and then at most ten times a second however often it is asked for. The
 * last request is always answered, so what is reported at rest is right.
 */
export function createReport(send: () => void) {
	let last = Number.NEGATIVE_INFINITY;
	let timer: ReturnType<typeof setTimeout> | undefined;

	function report() {
		if (timer !== undefined) return;
		const wait = last + PAUSE - performance.now();
		if (wait <= 0) now();
		else timer = setTimeout(now, wait);
	}
	function now() {
		timer = undefined;
		last = performance.now();
		send();
	}
	report.cancel = () => clearTimeout(timer);
	return report;
}
