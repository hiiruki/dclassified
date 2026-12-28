import type { SearchReply, SearchRequest } from './search.ts';
import { createIndex, type SearchIndexer } from './search-index.ts';
import { decodeSites } from './sites.ts';

let index: Promise<SearchIndexer> | undefined;

async function load(dataFolder: string): Promise<SearchIndexer> {
	const [sites, words] = await Promise.all(
		['index.json', 'search.json'].map(async (file) => {
			const response = await fetch(dataFolder + file);
			if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
			return response.json();
		})
	);
	return createIndex(decodeSites(sites), words);
}

addEventListener('message', async ({ data }: MessageEvent<SearchRequest>) => {
	const { id, dataFolder, query, limit } = data;
	let reply: SearchReply;
	try {
		index ??= load(dataFolder);
		const { find, sites } = await index;
		reply = { id, found: limit === null ? sites(query) : find(query, limit) };
	} catch (error) {
		// A failed download is tried again the next time.
		index = undefined;
		reply = { id, error: String(error) };
	}
	postMessage(reply);
});
