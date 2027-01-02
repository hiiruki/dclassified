import { allChanges, changePage } from '#lib/read/changes.ts';

export const csr = false;

export async function load() {
	const changes = await allChanges();
	return changePage(changes, 1);
}
