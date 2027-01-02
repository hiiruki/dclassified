import { readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { type ChangeEntry, ChangeLogSchema } from '#lib/data/schema.ts';

export const PAGE_SIZE = 500;

export interface ChangePageData {
	changes: ChangeEntry[];
	page: number;
	pages: number;
	total: number;
	baseline: ChangeEntry | null;
}

let cached: Promise<ChangeEntry[]> | null = null;

export function allChanges(): Promise<ChangeEntry[]> {
	cached ??= readFile('static/data/changes.json', 'utf8')
		.catch(() => '[]')
		.then((text) => v.parse(ChangeLogSchema, JSON.parse(text)).toReversed());
	return cached;
}

export function pageCount(changes: ChangeEntry[]): number {
	return Math.max(1, Math.ceil(changes.length / PAGE_SIZE));
}

export function changePage(changes: ChangeEntry[], page: number): ChangePageData {
	const pages = pageCount(changes);
	return {
		changes: changes.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
		page,
		pages,
		total: changes.length,
		baseline: changes.find((entry) => entry.kind === 'baseline') ?? null
	};
}
