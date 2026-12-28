import type { Logos } from './schema.ts';

export type Logo = Logos[string];

const maps = new Map<string, Promise<Logos>>();

/** The operator logo map, fetched once per build of the page. */
export function loadLogos(url: string): Promise<Logos> {
	let map = maps.get(url);
	if (!map) {
		map = fetch(url).then((response) => {
			if (!response.ok) throw new Error(`Logos: HTTP ${response.status}`);
			return response.json();
		});
		maps.set(url, map);
		map.catch(() => maps.delete(url));
	}
	return map;
}
