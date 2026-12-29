import { readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { IdMapSchema, QualitySchema } from '#lib/data/schema.ts';

export const csr = false;

interface Review {
	a: string;
	b: string;
	distanceM: number;
	reason: string;
}

export async function load() {
	const [qualityText, reviewText, idsText] = await Promise.all([
		readFile('static/data/quality.json', 'utf8'),
		readFile('data/review.json', 'utf8'),
		readFile('data/ids.json', 'utf8')
	]);
	const quality = v.parse(QualitySchema, JSON.parse(qualityText));
	const reviews = JSON.parse(reviewText) as Review[];
	const ids = v.parse(IdMapSchema, JSON.parse(idsText));
	const slugs = new Map<string, string>();
	for (const { slug, refs } of ids) for (const ref of refs) slugs.set(ref, slug);
	const byReason = new Map<string, number>();
	for (const review of reviews) {
		byReason.set(review.reason, (byReason.get(review.reason) ?? 0) + 1);
	}
	return {
		quality,
		reviews: {
			total: reviews.length,
			reasons: [...byReason].toSorted(([, a], [, b]) => b - a),
			sample: reviews.slice(0, 60).map((review) => ({
				...review,
				aSlug: slugs.get(review.a) ?? null,
				bSlug: slugs.get(review.b) ?? null
			}))
		}
	};
}
