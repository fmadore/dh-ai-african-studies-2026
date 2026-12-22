/**
 * The 192px square avatar for a participant's portrait. Every place that shows
 * a portrait shows it at 6rem or less, and the 640px files made the directory
 * download half a megabyte it never displayed. `npm run optimize:images` writes
 * the thumbnails; tests/unit/site-data.test.ts checks each portrait has one.
 */
export function portraitThumbnail(photoUrl: string | undefined): string | undefined {
	return photoUrl?.replace(/\/([^/]+)\.\w+$/, '/thumbs/$1.webp');
}
