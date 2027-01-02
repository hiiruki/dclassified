import { error } from '@sveltejs/kit';
import type { EntryGenerator, PageServerLoad } from './$types';
import { allChanges, changePage, pageCount } from '#lib/read/changes.ts';

export const csr = false;

export const entries: EntryGenerator = async () => {
	const changes = await allChanges();
	return Array.from({ length: Math.max(0, pageCount(changes) - 1) }, (_, i) => ({
		page: String(i + 2)
	}));
};

export const load: PageServerLoad = async ({ params }) => {
	const changes = await allChanges();
	const page = Number(params.page);
	if (!Number.isInteger(page) || page < 2 || page > pageCount(changes)) error(404);
	return changePage(changes, page);
};
