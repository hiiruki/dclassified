// Many small files in one R2 object. R2 charges for every object written, and a change of the shared
// styles changes 29,000 site pages at once. `scripts/upload-dc-pages.ts` writes the packs and
// `dc-pages.js` reads them.
//
// A pack is the length of its index in 4 bytes, the index as JSON (`name: [start, end]`, counted
// from the end of the index), and the files one after the other.

/** Prefixes that are stored in packs. Everything else in the bucket is one object per file. */
export const PACKED = ['dc', 'city', 'og'];

/** A page reads its whole pack, so a pack has to stay small. Changing this moves every file. */
export const PACKS = 1024;

/** @param {string} prefix @param {number} number */
export const packKey = (prefix, number) => `packs/${prefix}/${number}`;

/**
 * The pack a file is in: FNV-1a of its name.
 * @param {string} name
 */
export function packOf(name) {
	let hash = 0x811c9dc5;
	for (let i = 0; i < name.length; i++) {
		hash = Math.imul(hash ^ name.charCodeAt(i), 0x01000193);
	}
	return (hash >>> 0) % PACKS;
}

/**
 * @param {[name: string, content: Uint8Array][]} files
 * @returns {Uint8Array<ArrayBuffer>}
 */
export function pack(files) {
	/** @type {Record<string, [number, number]>} */
	const index = {};
	let size = 0;
	for (const [name, content] of files) {
		index[name] = [size, size + content.length];
		size += content.length;
	}
	const head = new TextEncoder().encode(JSON.stringify(index));
	const bytes = new Uint8Array(4 + head.length + size);
	new DataView(bytes.buffer).setUint32(0, head.length);
	bytes.set(head, 4);
	for (const [name, content] of files) {
		bytes.set(content, 4 + head.length + (index[name]?.[0] ?? 0));
	}
	return bytes;
}

/**
 * @param {ArrayBuffer} buffer
 * @param {string} name
 * @returns {Uint8Array<ArrayBuffer> | null}
 */
export function unpack(buffer, name) {
	const body = 4 + new DataView(buffer).getUint32(0);
	const index = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, body - 4)));
	const place = index[name];
	return place ? new Uint8Array(buffer, body + place[0], place[1] - place[0]) : null;
}
