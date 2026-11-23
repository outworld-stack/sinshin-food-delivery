import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Uses the installed browser and existing Tailwind compiler; no test dependencies
// or application services are needed. Run with PRODUCT_LAYOUT_BROWSER if Chrome
// lives outside the usual Windows/Linux locations.
const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const browserPath = [process.env.PRODUCT_LAYOUT_BROWSER,
	'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
	'C:/Program Files/Google/Chrome/Application/chrome.exe',
	'/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((path): path is string => Boolean(path && existsSync(path)))
assert(browserPath, 'Set PRODUCT_LAYOUT_BROWSER to a Chrome/Chromium executable')

const moduleRequire = createRequire(import.meta.resolve('@tailwindcss/vite'))
const { compile } = await import(moduleRequire.resolve('@tailwindcss/node'))
const { Scanner } = await import(moduleRequire.resolve('@tailwindcss/oxide'))
const builder = await compile(await readFile(join(appRoot, 'src/styles.css'), 'utf8'), { base: join(appRoot, 'src'), onDependency() {} })
const scanner = new Scanner({ sources: [{ base: appRoot, pattern: '{src,scripts}/**/*.{ts,tsx}', negated: false }] })
const css = builder.build(scanner.scan())

const mocks: Record<string, string> = {
	'#/i18n': `import { fa } from ${JSON.stringify(join(appRoot, 'src/i18n/fa.ts'))};
		import { ar } from ${JSON.stringify(join(appRoot, 'src/i18n/ar.ts'))};
		export function useI18nSafe(){ const lang = window.layoutLang;
		const formatter = new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'fa-IR');
		return { lang, t: lang === 'ar' ? ar : fa, fmt: { price: n => formatter.format(n), num: n => formatter.format(n) } } }
		export const useI18n=useI18nSafe; export const tpl=(text,vars)=>text.replace('{n}',String(vars.n));`,
	'#/stores/cartStore': `const state={ items:[{productId:'anchor',quantity:1}], addItem:(...args)=>window.layoutAdded.push(args) };
		export const useCartStore=select=>select(state);`,
	'#/stores/toastStore': 'export const useToastStore=select=>select({showToast(){}});',
	'#/hooks/shared/useMenuLive': 'export function useMenuLive(){}',
	'#/lib/neshan-sdk': 'export const NESHAN_KEY="";export const NESHAN_STYLE="";export async function loadNeshanSdk(){throw new Error("Map unavailable in the no-key fallback fixture")}',
	'#/utils/queryOptions': 'export const similarProductsOptions=id=>({queryKey:["similar",id]});',
	'@tanstack/react-query': `export const useQuery=()=>({data:{products:window.layoutProducts,strict:false},isError:false});
		export const useQueries=options=>options.queries.map(useQuery);
		export const useQueryClient=()=>({invalidateQueries(){}});`,
	'@tanstack/react-router': `import {createElement} from 'react';
		export const Link=({children,className,...props})=>createElement('a',{className,href:'#',...Object.fromEntries(Object.entries(props).filter(([key])=>key.startsWith('data-')))},children);`,
}
const bundled = await Bun.build({
	entrypoints: [join(appRoot, 'scripts/test-product-card-layout.fixture.tsx')], target: 'browser',
	plugins: [{ name: 'layout-fixtures', setup(build) {
		build.onResolve({ filter: /^(#\/|@tanstack\/react-)/ }, (args) =>
			args.path in mocks ? { path: args.path, namespace: 'layout-mock' } : undefined)
		build.onLoad({ filter: /.*/, namespace: 'layout-mock' }, (args) => ({ contents: mocks[args.path]!, loader: 'js' }))
	} }],
})
assert(bundled.success, bundled.logs.map(String).join('\n'))
const script = await bundled.outputs[0]!.text()
const server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
	const path = new URL(request.url).pathname
	if (path === '/bundle.js') return new Response(script, { headers: { 'Content-Type': 'text/javascript' } })
	if (path === '/styles.css') return new Response(css, { headers: { 'Content-Type': 'text/css' } })
	if (path.startsWith('/fonts/')) return new Response(Bun.file(join(appRoot, 'public', path)))
	return new Response('<!doctype html><html dir="rtl"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><style>body{margin:0;padding:16px}*{animation:none!important;transition:none!important}</style></head><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>', { headers: { 'Content-Type': 'text/html' } })
} })

class DevTools {
	private id = 0
	private pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>()
	readonly errors: string[] = []
	readonly navigations: string[] = []
	constructor(private socket: WebSocket) {
		socket.addEventListener('message', (event) => {
			const data = JSON.parse(String(event.data))
			if (data.method === 'Runtime.exceptionThrown') this.errors.push(JSON.stringify(data.params.exceptionDetails))
			if (data.method === 'Page.frameRequestedNavigation') this.navigations.push(data.params.url)
			if (data.method === 'Fetch.requestPaused') {
				// Block map tile/iframe and navigation requests to keep verification local.
				this.navigations.push(data.params.request.url)
				void this.call('Fetch.failRequest', { requestId: data.params.requestId, errorReason: 'Aborted' })
			}
			if (!data.id) return
			const task = this.pending.get(data.id)
			if (!task) return
			this.pending.delete(data.id)
			if (data.error) task.reject(new Error(JSON.stringify(data.error)))
			else task.resolve(data.result)
		})
	}
	call(method: string, params: Record<string, unknown> = {}): Promise<any> {
		const id = ++this.id
		return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.socket.send(JSON.stringify({ id, method, params })) })
	}
	async evaluate(expression: string): Promise<any> {
		const result = await this.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
		assert(!result.exceptionDetails, JSON.stringify(result.exceptionDetails))
		return result.result.value
	}
	close() { this.socket.close() }
}

const profile = await mkdtemp(join(tmpdir(), 'sinshin-layout-'))
const browser = Bun.spawn([browserPath, '--headless=new', '--remote-debugging-port=0',
	`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
	'--disable-features=Translate', 'about:blank'], { stdout: 'ignore', stderr: 'pipe' })
let devtools: DevTools | undefined
try {
	const reader = browser.stderr.getReader()
	let logs = ''
	let endpoint: string | undefined
	const startup = setTimeout(() => browser.kill(), 15_000)
	while (!endpoint) {
		const { done, value } = await reader.read()
		assert(!done, `Chrome did not start: ${logs}`)
		logs += new TextDecoder().decode(value)
		endpoint = /DevTools listening on (ws:\/\/[^\s]+)/.exec(logs)?.[1]
	}
	clearTimeout(startup)
	void reader.cancel()
	const address = new URL(endpoint)
	const target = await fetch(`http://${address.host}/json/new?about:blank`, { method: 'PUT' }).then((response) => response.json()) as { webSocketDebuggerUrl: string }
	const socket = new WebSocket(target.webSocketDebuggerUrl)
	await new Promise<void>((resolve, reject) => { socket.addEventListener('open', () => resolve(), { once: true }); socket.addEventListener('error', () => reject(new Error('Chrome connection failed')), { once: true }) })
	devtools = new DevTools(socket)
	await devtools.call('Runtime.enable')
	await devtools.call('Page.enable')
	await devtools.call('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }, { urlPattern: 'http://neshan.org/*' }] })
	await devtools.call('Emulation.setDeviceMetricsOverride', { width: 320, height: 1000, deviceScaleFactor: 1, mobile: true })
	await devtools.call('Page.navigate', { url: `http://127.0.0.1:${server.port}` })
	await devtools.evaluate(`new Promise(resolve => { const check=()=>window.renderLayout&&document.querySelector('[data-product-card]')?document.fonts.ready.then(resolve):setTimeout(check,50);check() })`)
	const beforeTick = await devtools.evaluate(`document.querySelector('#grid [role="timer"]').textContent`)
	await devtools.evaluate(`new Promise(resolve=>setTimeout(resolve,1200))`)
	assert.notEqual(await devtools.evaluate(`document.querySelector('#grid [role="timer"]').textContent`), beforeTick, 'The compact countdown ticks in the browser')
	const screenshotRoot = resolve(appRoot, '../..', '.tmp/product-card-layout')
	await mkdir(screenshotRoot, { recursive: true })

	const checkLayout = `(() => {
		const errors=[];const groups={};const rect=e=>e.getBoundingClientRect();
		const inside=(child,parent)=>{const a=rect(child),b=rect(parent);return a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1};
		for(const id of ['grid','similar','complements','preview']) {
			const cards=[...document.querySelectorAll('#'+id+' [data-product-card]')];
			if(cards.length!== (id==='preview'?2:4)) errors.push(id+' expected cards, got '+cards.length);
			groups[id]=cards.map((card,index)=>{
				const image=card.querySelector('[data-product-image]'),body=card.querySelector('[data-product-body]'),footer=card.querySelector('[data-product-footer]'),price=card.querySelector('[data-product-price]'),button=footer?.querySelector('button');
				for(const [name,node] of [['image',image],['body',body],['footer',footer],['price',price],['button',button]]) if(!node||!inside(node,card)) errors.push(id+'/'+index+' '+name+' exceeds card');
				if(price&&button&&rect(price).left<rect(button).right-1&&rect(price).right>rect(button).left+1&&rect(price).top<rect(button).bottom-1&&rect(price).bottom>rect(button).top+1) errors.push(id+'/'+index+' price overlaps button');
				const title=card.querySelector('h3'),description=body?.querySelector('p');
				for(const [name,node] of [['title',title],['description',description]]) if(node) {const s=getComputedStyle(node);if(s.webkitLineClamp!=='2') errors.push(id+'/'+index+' '+name+' must clamp to two lines');if(rect(node).height>2*parseFloat(s.lineHeight)+1) errors.push(id+'/'+index+' '+name+' taller than two lines')}
				const badge=card.querySelector('[data-discount-badge]');
				if(badge) {if(!/^[0-9۰-۹٠-٩]+[%٪]$/.test(badge.textContent.trim()))errors.push(id+'/'+index+' percentage-only badge');if(!inside(badge,image))errors.push(id+'/'+index+' badge exceeds image');if(rect(badge).right<rect(image).right-20||rect(badge).top>rect(image).top+20)errors.push(id+'/'+index+' badge is not top right')}
				const timer=card.querySelector('[role="timer"]');
				if(index<2&&!timer)errors.push(id+'/'+index+' missing active countdown');
				if(timer) {if(!inside(timer,image))errors.push(id+'/'+index+' countdown exceeds image');for(const child of timer.querySelectorAll('*'))if(rect(child).width&&rect(child).height&&!inside(child,timer))errors.push(id+'/'+index+' countdown child overflows')}
				if(price&&price.scrollWidth>price.clientWidth+1)errors.push(id+'/'+index+' price text overflows');
				const number=price?.querySelector('div span');if(number&&rect(number).height>parseFloat(getComputedStyle(number).lineHeight)+1)errors.push(id+'/'+index+' eight-digit price wraps');
				if(footer&&body&&Math.abs(rect(footer).bottom-(rect(body).bottom-parseFloat(getComputedStyle(body).paddingBottom)))>1)errors.push(id+'/'+index+' footer not at card bottom');
				return {width:rect(card).width,height:rect(card).height,imageWidth:rect(image).width,imageHeight:rect(image).height,footerTop:rect(footer).top-rect(card).top};
			});
			const heights=groups[id].map(x=>x.height);if(Math.max(...heights)-Math.min(...heights)>1)errors.push(id+' inconsistent card heights '+heights);
			const imageHeights=groups[id].map(x=>x.imageHeight);if(Math.max(...imageHeights)-Math.min(...imageHeights)>1)errors.push(id+' inconsistent image heights '+imageHeights);
		}
		if(document.documentElement.scrollWidth>innerWidth+1)errors.push('page overflows horizontally');
		return {errors,groups,width:innerWidth};
	})()`
	for (const width of [320, 360, 375, 390, 430]) {
		await devtools.call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: true })
		for (const lang of ['fa', 'ar'] as const) {
			await devtools.evaluate(`window.renderLayout('${lang}'); new Promise(resolve=>setTimeout(resolve,100))`)
			for (const dark of [false, true]) {
				await devtools.evaluate(`document.documentElement.classList.toggle('dark',${dark});new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
				const result = await devtools.evaluate(checkLayout)
				assert.deepEqual(result.errors, [], `${width}px ${lang} ${dark ? 'dark' : 'light'}: ${JSON.stringify(result)}`)
				if (!dark && (width === 320 || width === 430)) {
					const metrics = await devtools.call('Page.getLayoutMetrics')
					const screenshot = await devtools.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
						clip: { x: 0, y: 0, width, height: Math.ceil(metrics.cssContentSize.height), scale: 1 } })
					await Bun.write(join(screenshotRoot, `${width}-${lang}.png`), Buffer.from(screenshot.data, 'base64'))
					if (width === 320) {
						const viewport = await devtools.call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 320, height: 850, scale: 1 } })
						await Bun.write(join(screenshotRoot, `320-${lang}-viewport.png`), Buffer.from(viewport.data, 'base64'))
					}
				}
			}
		}
		console.log(`Product card browser layouts passed at ${width}px (fa/ar, light/dark, grid/recommendations/previews, images/placeholders, countdowns and narrow prices).`)
	}
	await devtools.call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false })
	await devtools.evaluate(`window.renderLayout('fa'); new Promise(resolve=>setTimeout(resolve,100))`)
	const desktop = await devtools.evaluate(checkLayout)
	assert.deepEqual(desktop.errors, [], `Desktop: ${JSON.stringify(desktop)}`)
	for (const cards of Object.values(desktop.groups) as Array<Array<{ imageWidth: number; imageHeight: number }>>) {
		for (const card of cards) assert(Math.abs(card.imageWidth / card.imageHeight - 4 / 3) < 0.02, 'Desktop preserves the 4:3 image ratio')
	}
	console.log('Desktop card layout passed at 1280px with the existing 4:3 image ratio.')
	await devtools.call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 1000, deviceScaleFactor: 1, mobile: false })
	const fullTimers = await devtools.evaluate(`(() => {
		const timers=[...document.querySelectorAll('#similar [role="timer"],#box-timer [role="timer"]')];
		return timers.map(timer=>{const label=[...timer.querySelectorAll('span')].find(span=>span.textContent.trim()==='پایان تخفیف');return {width:timer.closest('[data-product-card]')?.getBoundingClientRect().width,labelVisible:!!label&&getComputedStyle(label).display!=='none'&&label.getBoundingClientRect().width>0}});
	})()`)
	assert(fullTimers.length >= 3 && fullTimers.every((timer: { labelVisible: boolean }) => timer.labelVisible), 'Desktop narrow cards and the detail box retain the full countdown label')
	assert(fullTimers.some((timer: { width?: number }) => timer.width && timer.width < 300), 'The desktop timer check includes cards narrower than 300px')
	console.log('Desktop narrow-card and detail-box countdown presentation remains full at 1024px.')
	await devtools.call('Emulation.setDeviceMetricsOverride', { width: 320, height: 1000, deviceScaleFactor: 1, mobile: true })
	await devtools.evaluate(`window.renderLayout('fa',true);new Promise(resolve=>setTimeout(resolve,100))`)
	await devtools.evaluate(`new Promise(resolve=>setTimeout(resolve,2400))`)
	const expired = await devtools.evaluate(`(() => {
		const cards=[...document.querySelectorAll('#grid [data-product-card]')];
		return {badgeCount:document.querySelectorAll('[data-discount-badge]').length,timerCount:document.querySelectorAll('[role="timer"]').length,
			prices:cards.slice(0,2).map(c=>c.querySelector('[data-product-price]').textContent),ended:window.layoutEnded};
	})()`)
	assert.equal(expired.badgeCount, 0, 'Product and selected-size badges expire despite cached active flags')
	assert.equal(expired.timerCount, 0, 'Expired timers disappear')
	assert(expired.prices.every((price: string) => price.includes(new Intl.NumberFormat('fa-IR').format(12345678))), 'Product and selected-size prices return to their original values')
	assert.equal(expired.ended, 1, 'Countdown onEnd fires once')
	await devtools.evaluate(`new Promise(resolve=>setTimeout(resolve,1200))`)
	assert.equal(await devtools.evaluate('window.layoutEnded'), 1, 'Countdown does not repeat onEnd after expiry')
	// Verify the same location and navigation components used by article blocks
	// and the courier destination panel. External navigation is intercepted above.
	const checkChooser = `(() => {
		const dialog=document.querySelector('dialog'),errors=[];
		if(!dialog?.open)return ['Chooser not open'];
		const r=dialog.getBoundingClientRect();if(r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight)errors.push('Chooser exceeds viewport');
		if(dialog.scrollWidth>dialog.clientWidth+1)errors.push('Chooser contents overflow');
		if(dialog.querySelectorAll('input[type="radio"]').length!==2)errors.push('App and website choices must remain available');
		if([...dialog.querySelectorAll('button')].slice(0,2).some(button=>button.disabled))errors.push('Ready chooser still locating');
		return errors;
	})()`
	const cancelChooser = `document.querySelector('dialog button:last-child')?.click();new Promise(resolve=>setTimeout(resolve,50))`
	await devtools.call('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36', platform: 'Linux armv8l' })
	for (const width of [320, 360, 375, 390, 430]) {
		await devtools.call('Emulation.setDeviceMetricsOverride', { width, height: 850, deviceScaleFactor: 1, mobile: true })
		await devtools.evaluate(`localStorage.clear();window.renderNavigation({lat:35.6,lng:51.3});new Promise(resolve=>setTimeout(resolve,50))`)
		const map = await devtools.evaluate(`document.querySelector('#navigation iframe')?.getAttribute('src')`)
		assert(map?.includes('openstreetmap.org/export/embed.html') && map.includes('marker=35.7%2C51.4'), 'Map fallback preserves destination coordinates')
		const callsBefore = await devtools.evaluate('window.layoutGpsCalls')
		await devtools.evaluate(`document.querySelector('#navigation button').click();new Promise(resolve=>setTimeout(resolve,50))`)
		assert.deepEqual(await devtools.evaluate(checkChooser), [], `${width}px navigation chooser`)
		assert.equal(await devtools.evaluate('window.layoutGpsCalls'), callsBefore, 'Live courier GPS skips browser GPS')
		// Moving the courier updates the prepared route while the chooser stays open.
		await devtools.evaluate(`window.renderNavigation({lat:35.61,lng:51.31});new Promise(resolve=>setTimeout(resolve,50))`)
		await devtools.evaluate(`document.querySelector('dialog input[value="app"]').click();new Promise(resolve=>setTimeout(resolve,30))`)
		await devtools.evaluate(`document.querySelector('dialog button').click();new Promise(resolve=>setTimeout(resolve,50))`)
		const fallback = await devtools.evaluate(`document.querySelector('dialog a')?.href`)
		assert.equal(fallback, 'https://neshan.org/maps/routing/car/origin/35.610000,51.310000/destination/35.700000,51.400000', 'App fallback retains latest live GPS origin and destination')
		assert(devtools.navigations.some((url) => url.startsWith('intent://') && url.includes('origin=35.610000,51.310000') && url.includes('S.browser_fallback_url=')), 'Android app handoff includes the Neshan package and explicit browser fallback')
		await devtools.evaluate(cancelChooser)
		await devtools.evaluate(`document.querySelector('#navigation button').click();new Promise(resolve=>setTimeout(resolve,30))`)
		assert.deepEqual(await devtools.evaluate(checkChooser), [], `${width}px website chooser`)
		await devtools.evaluate(`document.querySelector('dialog button').click();new Promise(resolve=>setTimeout(resolve,50))`)
		assert(devtools.navigations.includes('https://neshan.org/maps/routing/car/origin/35.610000,51.310000/destination/35.700000,51.400000'), 'Website handoff uses explicit live origin')
		console.log(`Shared article/courier location chooser passed at ${width}px: map fallback, live GPS origin, app intent, website route and app fallback.`)
	}
	await devtools.call('Browser.grantPermissions', { origin: `http://127.0.0.1:${server.port}`, permissions: ['geolocation'] })
	await devtools.call('Emulation.setGeolocationOverride', { latitude: 35.62, longitude: 51.32, accuracy: 5 })
	await devtools.evaluate(`window.renderNavigation(null,'ar');new Promise(resolve=>setTimeout(resolve,50));`)
	const beforeBrowserGps = await devtools.evaluate('window.layoutGpsCalls')
	await devtools.evaluate(`document.querySelector('#navigation button').click();new Promise(resolve=>setTimeout(resolve,150))`)
	assert.deepEqual(await devtools.evaluate(checkChooser), [], 'Arabic browser-GPS chooser')
	assert.equal(await devtools.evaluate('window.layoutGpsCalls'), beforeBrowserGps + 1, 'Absent live tracking requests browser GPS')
	await devtools.evaluate(`document.querySelector('dialog button').click();new Promise(resolve=>setTimeout(resolve,50))`)
	assert(devtools.navigations.includes('https://neshan.org/maps/routing/car/origin/35.620000,51.320000/destination/35.700000,51.400000'), 'Native browser GPS becomes route origin')
	await devtools.call('Browser.setPermission', { origin: `http://127.0.0.1:${server.port}`, permission: { name: 'geolocation' }, setting: 'denied' })
	await devtools.evaluate(`document.querySelector('#navigation button').click();new Promise(resolve=>setTimeout(resolve,150))`)
	assert.deepEqual(await devtools.evaluate(checkChooser), [], 'GPS-denied chooser remains usable')
	assert(await devtools.evaluate(`Boolean(document.querySelector('dialog output')?.textContent.trim())`), 'GPS denial explains origin fallback')
	await devtools.evaluate(`document.querySelector('dialog button').click();new Promise(resolve=>setTimeout(resolve,50))`)
	assert(devtools.navigations.includes('https://neshan.org/maps/routing/car/destination/35.700000,51.400000'), 'GPS failure preserves destination-only website routing')
	console.log('Shared navigation browser regressions passed: native browser GPS fallback, Arabic chooser, denied-GPS handling and destination-only route.')
	assert.deepEqual(devtools.errors, [], 'No browser runtime errors')
	console.log('Countdown browser regressions passed: ticking, cached product/size expiry, price/badge updates and one-shot onEnd.')
} finally {
	devtools?.close()
	browser.kill()
	await browser.exited
	server.stop(true)
	// Only remove the freshly allocated test profile inside the OS temp directory.
	assert(resolve(profile).startsWith(resolve(tmpdir()) + '/'.replace('/', process.platform === 'win32' ? '\\' : '/')))
	await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
}
