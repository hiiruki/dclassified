// Reads the PeeringDB facilities API and writes data/directories/peeringdb.json.
// Run by hand: node scripts/directories/peeringdb.mjs
import { writeFileSync } from 'node:fs';

const UA =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const response = await fetch('https://www.peeringdb.com/api/fac?limit=0', {
	headers: { 'user-agent': UA, accept: 'application/json' }
});
if (!response.ok) throw new Error(`PeeringDB answered ${response.status}`);
const raw = (await response.json()).data;

const clean = (s) =>
	typeof s === 'string'
		? s
				.normalize('NFC')
				.replace(/[\p{Cc}\s]+/gu, ' ')
				.trim()
		: '';
const entries = [];
const skipped = { coords: 0, country: 0, name: 0 };
for (const f of raw) {
	const lat = f.latitude;
	const lon = f.longitude;
	if (
		typeof lat !== 'number' ||
		typeof lon !== 'number' ||
		Math.abs(lat) > 90 ||
		Math.abs(lon) > 180
	) {
		skipped.coords++;
		continue;
	}
	const country = /^[A-Z]{2}$/.test(f.country ?? '') ? f.country : '';
	if (!country) {
		skipped.country++;
		continue;
	}
	const name = clean(f.name);
	if (!name) {
		skipped.name++;
		continue;
	}
	const street = [clean(f.address1), clean(f.address2)].filter(Boolean).join(', ');
	const locality = [clean(f.city), [clean(f.state), clean(f.zipcode)].filter(Boolean).join(' ')]
		.filter(Boolean)
		.join(', ');
	const address = [street, locality].filter(Boolean).join(', ') || undefined;
	const city = clean(f.city) || undefined;
	const operator = clean(f.org_name) || undefined;
	const website = /^https?:\/\//.test(f.website ?? '') ? f.website : undefined;
	const description = clean(f.notes) || undefined;
	const more = {};
	if (Number.isInteger(f.net_count) && f.net_count > 0) more.networks = f.net_count;
	if (Number.isInteger(f.carrier_count) && f.carrier_count > 0) more.carriers = f.carrier_count;
	if (Number.isInteger(f.ix_count) && f.ix_count > 0) more.ixs = f.ix_count;
	entries.push({
		key: `fac/${f.id}`,
		url: `https://www.peeringdb.com/fac/${f.id}`,
		name,
		...(operator && { operator }),
		...(address && { address }),
		...(city && { city }),
		country,
		position: [Number(lon.toFixed(6)), Number(lat.toFixed(6))],
		...(website && { website }),
		...(description && { description }),
		...more
	});
}
entries.sort((a, b) => Number(a.key.split('/')[1]) - Number(b.key.split('/')[1]));
const accessed = new Date().toISOString().slice(0, 10);
const out = { source: 'https://www.peeringdb.com/api/fac?limit=0', accessed, entries };
writeFileSync('data/directories/peeringdb.json', `${JSON.stringify(out)}\n`);
console.log('entries', entries.length, 'skipped', skipped);
