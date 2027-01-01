import { expect, test } from 'vitest';
import { operatorPhotoPath, photoPath } from './photos.ts';

test('gives each directory photo one path under our origin', () => {
	expect(
		photoPath(
			'https://static.datacentermap.com/company/silvernox-tech-venture-pvtltd/datacenter13006/Silvernox%20DC_thumb.webp',
			'13006'
		)
	).toBe('/photos/datacentermap/13006.webp');
	expect(
		photoPath(
			'https://cdn.baxtel.com/data-center/long-island-interconnect/photos/flickity_display_1025Connect-At-Night.jpg',
			'long-island-interconnect'
		)
	).toBe('/photos/baxtel/long-island-interconnect/flickity-display-1025connect-at-night.jpg');
});

test('takes no photo from another host or with another scheme', () => {
	expect(photoPath('https://example.com/photo.jpg', '1')).toBeNull();
	expect(photoPath('http://static.datacentermap.com/company/a/datacenter1/x.jpg', '1')).toBeNull();
	expect(photoPath('not a url', '1')).toBeNull();
});

test('gives an operator facility photo one stable path per website', () => {
	expect(
		operatorPhotoPath(
			'https://www.exoscale.com/static/img/dc-at-vie-1.png',
			'https://www.exoscale.com/datacenters/austria/#at-vie-1',
			0
		)
	).toBe('/photos/operators/exoscale-com-datacenters-austria-at-vie-1/1.png');
	expect(
		operatorPhotoPath('http://www.omadata.com/web/image/a/photo.jpg', 'http://www.omadata.com', 1)
	).toBeNull();
	expect(operatorPhotoPath('https://example.com/a.png', 'ftp://example.com', 0)).toBeNull();
});
