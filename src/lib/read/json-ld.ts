/**
 * Structured data as an element, for `{@html}`. Names come from the sources and are untrusted: without
 * a `<` in it, no text can end the element or start another.
 */
export const jsonLd = (data: object): string =>
	`<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`;
