/* JPKCom Desktop — browser scenario: the Reader's sanitiser on a parsed page — © Jean Pierre Kolb — MIT License

   Runs in a real browser, not with npm test:
     node tools/browser-check.mjs --lang en-GB --scenario tests/browser/reader-sanitize.mjs
   The walk of src/modules/reader/sanitize.js needs a real DOM (parser, namespaces); its pure parts are in
   tests/p04-reader.test.mjs. Each case: what a page contains, what is left of it. 'O' stands for the
   desktop's origin, the page is O/a/page.html, ids get the prefix 'p-'. */

const LONG = 70000;   // more children than one call takes arguments

const CASES = {
	'dangerous elements go with their content': [
		['<p>a</p><script>alert(1)</script><style>p{}</style><noscript>n</noscript><template><b>t</b></template>', '<p>a</p>'],
		['<iframe src="/x">i</iframe><object data="/x">o</object><embed src="/x"><link rel="stylesheet" href="/x"><meta charset="utf-8"><base href="https://evil.example/">b', 'b'],
		['<form action="/x"><input name="q"><button>go</button></form><select><option>1</option></select><textarea>t</textarea>c', 'c'],
		['<dialog open>d</dialog><canvas>c</canvas><map><area href="/x"></map><p hidden>h</p><ul role="menu"><li>m</li></ul>e', 'e'],
		['a<!-- c --><?pi x?>b', 'ab']
	],
	'unknown elements are unwrapped, what they hold is cleaned': [
		['<font color="red">x <b onclick="a()">y</b></font>', 'x <b>y</b>'],
		['<x-card><center><script>1</script>z</center></x-card>', 'z'],
		['<math><mi>k</mi><mtext><img src="/i.png" onerror="a()"></mtext></math>', 'k<img src="O/i.png" loading="lazy" decoding="async">'],
		['<svg><a href="javascript:a()"><path d="M0 0"/></a></svg>', '<svg><path d="M0 0"></path></svg>']
	],
	'attributes: only the listed ones': [
		['<p onclick="a()" ONMOUSEOVER="a()" style="color:red" data-x="1" tabindex="0" title="t" lang="de" dir="rtl">x</p>', '<p title="t" lang="de" dir="rtl">x</p>'],
		['<p dir="x" contenteditable popover="" slot="s" aria-label="l" aria-x1="v">x</p>', '<p aria-label="l">x</p>'],
		['<p id="a" class="box reader-lead reader-page" aria-labelledby="a b">x</p>', '<p id="p-a" class="c-box reader-lead c-reader-page" aria-labelledby="p-a p-b">x</p>'],
		['<pre style="x" tabindex="-1">k</pre>', '<pre tabindex="0" data-island="dark">k</pre>'],
		['<table background="/x"><tbody><tr><td width="5" colspan="2" headers="h">d</td></tr></tbody></table>', '<table><tbody><tr><td colspan="2" headers="p-h">d</td></tr></tbody></table>']
	],
	'links and media: checked and resolved against the page': [
		['<a href="b.html">1</a><a href="#s">2</a><a href="mailto:a@b.example">3</a>', '<a href="O/a/b.html">1</a><a href="#p-s">2</a><a href="mailto:a@b.example">3</a>'],
		['<a href="javascript:a()">1</a><a href=" java&#10;script:a()">2</a><a href="data:text/html,x">3</a><a href="vbscript:x">4</a>', '<a>1</a><a>2</a><a>3</a><a>4</a>'],
		['<a href="https://other.example/" target="_top" rel="opener" ping="/p">x</a>', '<a href="https://other.example/" target="_blank" rel="noopener noreferrer">x</a>'],
		['<img src="i.png" srcset="w=1,h=2/i.png 1x, javascript:a() 2x" onerror="a()" alt="t">', '<img src="O/a/i.png" srcset="O/a/w=1,h=2/i.png 1x" alt="t" loading="lazy" decoding="async">'],
		['<img src="data:image/svg+xml,<svg/>"><img src="data:image/png;base64,AA==">', '<img loading="lazy" decoding="async"><img src="data:image/png;base64,AA==" loading="lazy" decoding="async">'],
		['<video src="v.mp4" autoplay poster="javascript:a()"></video>', '<video src="O/a/v.mp4" controls=""></video>']
	],
	'SVG: drawing only, references within the page': [
		['<svg viewBox="0 0 1 1" onload="a()"><script>1</script><style>*{}</style><path d="M0 0" fill="url(#g)"/></svg>', '<svg viewBox="0 0 1 1"><path d="M0 0" fill="url(#p-g)"></path></svg>'],
		['<svg><foreignObject><b>h</b></foreignObject><image href="/x.png"/><animate attributeName="href" to="javascript:a()"/><set attributeName="x"/></svg>', '<svg></svg>'],
		['<svg><use href="#i"/><use href="/s.svg#i"/><use xlink:href="data:image/svg+xml,x"/></svg>', '<svg><use href="#p-i"></use><use></use><use></use></svg>'],
		['<svg><rect mask="url(/m.svg#m)" fill="red"/><rect mask="\\75rl(/m.svg#m)" stroke="rgb(1, 2, 3)"/><rect mask=\'image-set("/m.png" 1x)\' clip-path="url(\'#c\')"/></svg>',
			'<svg><rect fill="red"></rect><rect stroke="rgb(1, 2, 3)"></rect><rect clip-path="url(#p-c)"></rect></svg>'],
		['<svg><rect fill="color-mix(in srgb, red, blue)" clip-path="inset(calc(50% - 4px))"/></svg>', '<svg><rect fill="color-mix(in srgb, red, blue)" clip-path="inset(calc(50% - 4px))"></rect></svg>'],
		['<svg><text font-family="&quot;A B&quot;, serif" transform="rotate(4)" style="fill:red">t</text></svg>', '<svg><text font-family="&quot;A B&quot;, serif" transform="rotate(4)">t</text></svg>']
	]
};

/* In the page: each input parsed as the Reader does it and cleaned → what is left, as text */
const clean = async (D, inputs) => {
	const [{ sanitizeTree }, { parseInert }] = await Promise.all(['sanitize', 'parse'].map(f => import(new URL(`src/modules/reader/${f}.js`, D.env.root).href)));
	return inputs.map(html => {
		const { body } = parseInert(`<!doctype html><body>${html}`);
		sanitizeTree(body, { base: `${location.origin}/a/page.html`, prefix: 'p-', origin: location.origin, resolve: D.router.resolveUrl, styles: null, kept: [] });
		return body.innerHTML.replaceAll(location.origin, 'O');
	});
};

/* In the page: whole pages with very many siblings → how many line breaks and headings arrive */
const long = async (D, n) => {
	const { extract } = await import(new URL('src/modules/reader/extract.js', D.env.root).href);
	const lines = 'l<br>'.repeat(n);
	return Object.fromEntries(Object.entries({ body: lines, unknown: `<main><font>${lines}</font></main>`, heading: `<main><h2>${lines}</h2></main>` }).map(([name, html]) => {
		const { node } = extract(`<!doctype html><title>t</title><body>${html}`, `${location.origin}/a/page.html`,
			{ rules: [], separator: ' - ', prefix: 'p-', origin: location.origin, resolve: D.router.resolveUrl });
		return [name, node.querySelectorAll('br').length];
	}));
};

export default async ({ desk, assert }) => {
	for (const [name, cases] of Object.entries(CASES)) {
		const got = await desk(clean, cases.map(([html]) => html));
		const bad = cases.flatMap(([html, want], i) => (got[i] === want ? [] : [`\n    ${html}\n    is   ${got[i]}\n    want ${want}`]));
		assert(!bad.length, `${name}${bad.join('')}`);
	}
	const counts = await desk(long, LONG);
	assert(Object.values(counts).every(n => n === LONG), `long flat pages arrive whole: ${JSON.stringify(counts)}`);
};
