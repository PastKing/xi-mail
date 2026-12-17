import { parseHTML } from 'linkedom';
import domainUtils from '../utils/domain-uitls';
import { rewriteDocumentImages } from '../lib/attachment-images';
import { emailViewer } from './email-viewer';
import emailTextTemplate from './email-text';

const presentation = new Set([
	'class', 'id', 'style', 'title', 'alt', 'width', 'height', 'align', 'valign', 'dir', 'lang',
	'color', 'bgcolor', 'face', 'size', 'border', 'cellpadding', 'cellspacing', 'colspan', 'rowspan',
	'hidden', 'role', 'aria-label', 'aria-hidden', 'nowrap', 'start', 'type',
]);

function safeUrl(value, image) {
	if (image && /^data:image\/(?:png|gif|jpe?g|webp|avif);base64,/i.test(value)) return true;
	try {
		const { protocol } = new URL(value);
		return protocol === 'https:' || protocol === 'http:' || (!image && protocol === 'mailto:');
	} catch {
		return false;
	}
}

export default function emailHtmlTemplate(html, domain, urls) {
	// Strip active content before the separate sandbox and CSP enforced by emailViewer.
	try {
		const { document } = parseHTML(String(html || ''));
		for (const node of document.querySelectorAll('script,iframe,frame,frameset,object,embed,applet,meta,base,link,svg,math,template,noscript,input,button,select,textarea')) {
			node.remove();
		}
		rewriteDocumentImages(document, urls);
		const base = domainUtils.toOssDomain(domain);
		for (const node of document.querySelectorAll('*')) {
			const image = node.localName === 'img';
			const link = node.localName === 'a';
			for (const { name, value } of Array.from(node.attributes)) {
				if (presentation.has(name)) continue;
				if ((image && name === 'src') || (link && name === 'href')) {
					const url = base ? value.replace(/^{{domain}}/, () => base + '/') : value;
					if (safeUrl(url, image)) {
						node.setAttribute(name, url);
						continue;
					}
				}
				node.removeAttribute(name);
			}
			if (link && node.hasAttribute('href')) {
				node.setAttribute('target', '_blank');
				node.setAttribute('rel', 'noopener noreferrer');
			}
		}
		return emailViewer(document.toString());
	} catch {
		return emailTextTemplate(html);
	}
}
