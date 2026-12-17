// Rewrite only images with a matching key from the current message.
export function rewriteDocumentImages(document, urls) {
	if (!urls || !Object.keys(urls).length) return;
	for (const image of document.querySelectorAll('img')) {
		const src = image.getAttribute('src') || '';
		let key;
		if (src.startsWith('{{domain}}')) {
			key = src.slice(10);
		} else {
			try {
				const path = new URL(src, 'https://local.invalid').pathname;
				key = decodeURIComponent(path).replace(/^\/(?:api\/oss\/)?/, '');
			} catch {
				continue;
			}
		}
		if (Object.hasOwn(urls, key)) image.setAttribute('src', urls[key]);
	}
}
