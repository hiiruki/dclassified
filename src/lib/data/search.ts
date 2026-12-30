/** What a search can find. A place or an operator stands for all of its sites. */
export type SearchResult =
	/** `address` only for a site without a name, which nothing else tells from others. */
	| { kind: 'site'; id: number; address?: string }
	| { kind: 'operator'; name: string; count: number }
	/** `code` is ISO 3166-1 alpha-2. */
	| { kind: 'country'; code: string; count: number }
	| { kind: 'city'; name: string; country: string; count: number }
	/** A parsed latitude and longitude from the query. */
	| { kind: 'coordinates'; lat: number; lon: number };

/** Without a limit it asks for the IDs of all matching sites. */
export interface SearchRequest {
	id: number;
	dataFolder: string;
	query: string;
	limit: number | null;
}
export type SearchReply = { id: number } & (
	| { found: SearchResult[] | number[] }
	| { error: string }
);

/**
 * Both searches answer in the order they were asked, so a late answer never follows a newer one.
 * They reject when the worker or its data did not load. The next call tries again.
 */
export interface SiteSearch {
	/** Best first. A blank query finds the operators, countries and cities with the most sites. */
	find(query: string, limit: number): Promise<SearchResult[]>;
	/** IDs of all matching sites, best first. A blank query finds none. */
	sites(query: string): Promise<number[]>;
	/** Ends the worker. Open questions reject. */
	close(): void;
}

/** @param dataFolder absolute URL of the published data, ending in `/` */
export function createSiteSearch(dataFolder: string): SiteSearch {
	let worker: Worker | undefined;
	let lastId = 0;
	const waiting = new Map<number, PromiseWithResolvers<SearchResult[] | number[]>>();

	function stop(reason: string) {
		worker?.terminate();
		worker = undefined;
		for (const { reject } of waiting.values()) reject(new Error(reason));
		waiting.clear();
	}

	function start(): Worker {
		const started = new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' });
		started.onmessage = ({ data }: MessageEvent<SearchReply>) => {
			if ('error' in data) waiting.get(data.id)?.reject(new Error(data.error));
			else waiting.get(data.id)?.resolve(data.found);
			waiting.delete(data.id);
		};
		started.onerror = () => stop('The search worker failed');
		return started;
	}

	function ask(query: string, limit: number | null) {
		worker ??= start();
		const id = ++lastId;
		const answer = Promise.withResolvers<SearchResult[] | number[]>();
		waiting.set(id, answer);
		worker.postMessage({ id, dataFolder, query, limit } satisfies SearchRequest);
		return answer.promise;
	}

	return {
		find: (query, limit) => ask(query, limit) as Promise<SearchResult[]>,
		sites: (query) => ask(query, null) as Promise<number[]>,
		close: () => stop('The search was closed')
	};
}
