/** State in the address, readable by anyone: `#map=…&lock=…&operator=…`. */
export const hashParams = (hash = location.hash): URLSearchParams =>
	new URLSearchParams(hash.slice(1));

/** Slashes and commas have no meaning in a parameter and stay readable. The rest is encoded. */
export const formatHash = (params: URLSearchParams): string => {
	const text = params
		.toString()
		.replaceAll('%2F', '/')
		.replaceAll('%2C', ',')
		// Chat programs take a dot at the end of a link for the end of the sentence.
		.replace(/\.$/, '%2E');
	return text ? `#${text}` : '';
};

export function replaceHash(params: URLSearchParams): void {
	const hash = formatHash(params);
	try {
		history.replaceState(history.state, '', hash || location.pathname + location.search);
	} catch {
		// Browsers refuse more than about 100 of these in 30 seconds. The next one says it all again.
	}
}
