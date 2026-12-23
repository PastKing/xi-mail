import DOMPurify from 'dompurify'
import { marked } from 'marked'

export const noticeTypes = [
    ['default','noticeDefault'], ['ongoing','noticeOngoing'], ['success','noticeSuccess'],
    ['warning','noticeWarning'], ['error','noticeError']
]

export function noticeTime(stamp, locale) {
    if (!stamp) return ''
    let language
    try { language = Intl.getCanonicalLocales(locale)[0] } catch { language = 'zh' }
    return new Date(stamp).toLocaleString(language, {
        year:'numeric', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false
    })
}

const svgTags = ['svg','g','path','circle','ellipse','rect','line','polyline','polygon']
const svgAttrs = ['viewbox','width','height','d','points','x','y','rx','ry','cx','cy','r','x1','x2','y1','y2',
    'fill','fill-rule','clip-rule','stroke','stroke-width','stroke-linecap','stroke-linejoin','opacity','transform']
const htmlAttrs = ['href','src','alt','title','style']
const paint = /^(?:[a-z]+|#[\da-f]{3,8}|(?:rgba?|hsla?)\([\d.,%\s/+-]+\))$/i
const spacing = /^(?:0|(?:\d|[1-5]\d|6[0-4])px)$/

// Allow static geometry only. In particular, SVG paint may not reference a URL.
function cleanIcon(el) {
    if (!svgTags.includes(el.localName)) {
        el.remove()
        return
    }
    for (const attr of [...el.attributes]) {
        const name = attr.name.toLowerCase()
        if (!svgAttrs.includes(name) || (['fill','stroke'].includes(name) && !paint.test(attr.value.trim()))) {
            el.removeAttribute(attr.name)
        }
    }
}

function cleanLayout(el) {
    const {color, display, gap, marginTop, alignItems, justifyContent} = el.style
    el.removeAttribute('style')
    if (paint.test(color)) el.style.color = color
    if (['flex','inline-flex'].includes(display)) {
        el.style.display = display
        el.style.flexWrap = 'wrap'
        if (spacing.test(gap)) el.style.gap = gap
        if (['center','flex-start','flex-end'].includes(alignItems)) el.style.alignItems = alignItems
        if (['center','flex-start','flex-end','space-between'].includes(justifyContent)) el.style.justifyContent = justifyContent
    }
    if (spacing.test(marginTop)) el.style.marginTop = marginTop
}

// Markdown 生成的标签和直接输入的 HTML 使用同一套白名单。
function noticeDocument(content) {
    const html = marked.parse(content, { gfm:true, breaks:true, async:false })
    const root = DOMPurify.sanitize(html, {
        ALLOWED_TAGS: ['p','div','br','a','img','span','strong','b','em','i','u','s','del','small','ul','ol','li','h1','h2','h3','h4','h5','h6','hr','blockquote','pre','code',
            'table','thead','tbody','tr','th','td',...svgTags],
        ALLOWED_ATTR: [...htmlAttrs,...svgAttrs],
        ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, RETURN_DOM: true
    })
    for (const el of root.querySelectorAll('*')) {
        if (el.namespaceURI === 'http://www.w3.org/2000/svg') {
            cleanIcon(el)
            continue
        }
        for (const attr of [...el.attributes]) {
            if (!htmlAttrs.includes(attr.name)) el.removeAttribute(attr.name)
        }
        if (el.hasAttribute('style')) cleanLayout(el)
    }
    // Plain text above a block of HTML links should retain its own line breaks.
    for (const node of [...root.childNodes]) {
        if (node.nodeType !== 3 || !node.textContent.trim() || !node.textContent.includes('\n')) continue
        const text = root.ownerDocument.createElement('span')
        text.style.whiteSpace = 'pre-line'
        text.textContent = node.textContent.replace(/^\s*\n|\n\s*$/g,'')
        node.replaceWith(text)
    }
    for (const a of root.querySelectorAll('a[href]')) {
        a.target = '_blank'
        a.rel = 'noopener noreferrer nofollow'
        if (a.querySelector('svg') && !a.textContent.trim()) a.setAttribute('aria-label', a.title || a.getAttribute('href'))
    }
    for (const img of root.querySelectorAll('img')) {
        img.referrerPolicy = 'no-referrer'
        img.loading = 'lazy'
    }
    return root
}

export function renderNotice(content) {
    return content ? noticeDocument(content).innerHTML : ''
}

export function noticeSummary(content) {
    if (!content) return ''
    const root = noticeDocument(content)
    for (const br of root.querySelectorAll('br')) br.replaceWith(' ')
    return root.textContent.replace(/\s+/g,' ').trim().slice(0,160) ||
        root.querySelector('img')?.alt || root.querySelector('a')?.getAttribute('href') || ''
}
