<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { page } from '$app/state';
	import { onNavigate, afterNavigate } from '$app/navigation';
	import { entrance } from '$lib/stores/entrance.svelte';
	import { aboutOverlay } from '$lib/stores/aboutOverlay.svelte';
	import { scrollState } from '$lib/stores/scrollState.svelte';
	import { playIntro, introPending } from '$lib/animations/intro';
	import type { Bloom } from '$lib/components/Nav.svelte';
	import { startSmoothScroll, type SmoothScroll } from '$lib/animations/smoothScroll';
	import 'lenis/dist/lenis.css';
	import Nav from '$lib/components/Nav.svelte';
	import Footer from '$lib/components/Footer.svelte';
	import AboutOverlay from '$lib/components/AboutOverlay.svelte';
	import MusicPlayer from '$lib/components/MusicPlayer.svelte';
	import Cursor from '$lib/components/Cursor.svelte';

	let { data, children } = $props();

	const settings = $derived(data.siteSettings);
	const isHome = $derived(page.url.pathname === '/');

	/*
	  Entrance, on a hard load. The nav and the music player are served hidden
	  (see stores/entrance.svelte.ts). On the first homepage load of a session
	  the intro plays (animations/intro.ts) and lets them in as its last beat,
	  blooming out of the mark; on every other hard load they simply fade and
	  grow in where they stand, as soon as the JavaScript is ready. The page
	  content is never touched — an earlier version faded it too, and the
	  mark's own fade ran unseen inside an invisible parent.
	*/
	let curtainEl: HTMLDivElement | undefined = $state();
	let navEl: HTMLElement | undefined = $state();
	let playerEl: HTMLElement | undefined = $state();
	/* Where the chrome blooms from during the intro: the mark's centre, as a
	   vertical offset from each piece's resting place. Zero otherwise. */
	let navBloom = $state<Bloom | null>(null);
	let playerBloom = $state<Bloom | null>(null);

	$effect(() => {
		// Untracked: the intro flips `revealed` as one of its beats, and a
		// tracked read would re-run this effect right there — tearing the
		// intro down mid-flight.
		if (untrack(() => entrance.revealed)) return;
		if (!curtainEl || !introPending() || !untrack(() => isHome)) {
			entrance.reveal();
			return;
		}
		const icon = document.querySelector('[data-animation-target="homepage-icon"]');
		if (icon && navEl && playerEl) {
			const from = icon.getBoundingClientRect();
			const centre = (r: DOMRect) => r.top + r.height / 2;
			const fromY = centre(from);
			navBloom = { y: fromY - centre(navEl.getBoundingClientRect()), scale: 0.6, ms: 900 };
			playerBloom = { y: fromY - centre(playerEl.getBoundingClientRect()), scale: 0.6, ms: 900 };
		}
		return playIntro({ curtain: curtainEl, reveal: () => entrance.reveal() });
	});

	/*
	  Page transition. There is no scroll-driven motion anywhere on the site any
	  more — content does not react to the reader moving through a page. The only
	  motion is between pages: a glass veil frosts over the content, the swap
	  happens behind it, and it clears.

	  It is the same vocabulary as the rest of the site — the nav pills, the work
	  hover panel and the about overlay are all backdrop blur over a wash — and
	  because the veil is `position: fixed` the blur only ever costs the viewport,
	  not the full height of a 20,000px gallery.

	  The first version ran 220/280ms and faded the element's opacity. Both were
	  wrong. 220ms is too quick to register, and — the real bug — fading an
	  element that carries a `backdrop-filter` blends the filtered backdrop with
	  the unfiltered one, so at half opacity the page underneath is still sharp.
	  The frost only ever arrived in the last instant, which is why the whole
	  thing read as content vanishing and reappearing rather than dissolving.

	  So the element's opacity now stays at 1 throughout and the **blur radius**
	  is what animates. The page visibly defocuses, and the wash arrives with it.

	  Two states rather than one, because a `backdrop-filter` that is always on
	  costs a compositing pass on every frame the reader scrolls: `armed` puts
	  the element on screen doing nothing (blur 0), `active` runs the ramp. At
	  rest it carries no filter at all.

	  Out is slower than in: covering should feel decisive, uncovering should feel
	  like it is getting out of the way.
	*/
	const VEIL_IN_MS = 380;
	const VEIL_OUT_MS = 520;

	let armed = $state(false);
	let active = $state(false);
	let veilEl: HTMLDivElement | undefined = $state();

	/* Smooth scrolling lives here rather than in the root layout so it never
	   touches the Sanity Studio, which owns its own scrolling. */
	let scroller: SmoothScroll | null = null;

	$effect(() => {
		scroller = startSmoothScroll();
		return () => {
			scroller?.destroy();
			scroller = null;
		};
	});

	/*
	  The nav and the music player leave on the way down a page and come back
	  on the first scroll up, so neither sits over the content — or, on a
	  phone, over the footer — while it is being read. Near the top they are
	  always there. Small movements are ignored so a resting finger or the
	  tail of a glide does not flicker them, and the position is clamped so
	  iOS's rubber-band bounce off the bottom does not read as a scroll up.
	*/
	const CHROME_TOP_ZONE = 80;
	const CHROME_MIN_TRAVEL = 6;
	let lastY = 0;

	function handleScroll() {
		if (scrollLocked) return;
		const max = document.documentElement.scrollHeight - window.innerHeight;
		const y = Math.max(0, Math.min(window.scrollY, max));
		const travel = y - lastY;
		if (y <= CHROME_TOP_ZONE) {
			scrollState.chromeHidden = false;
			lastY = y;
			return;
		}
		if (Math.abs(travel) < CHROME_MIN_TRAVEL) return;
		scrollState.chromeHidden = travel > 0;
		lastY = y;
	}

	/*
	  The about overlay is modal, so the page under it must not scroll. Stopping
	  Lenis covers the wheel, but not Safari: there the page still moved under
	  the glass — by touch on iOS, which ignores `overflow: hidden` on the root,
	  and by a wheel that chains out of the overlay's own panel on the desktop.
	  Pinning the body in place is the one lock every Safari honours. The page
	  is held at its scroll offset while pinned and put back on release, and the
	  scrollbar's gutter is kept so nothing shifts sideways when it goes.
	*/
	let scrollLocked = false;
	let lockedY = 0;

	function lockScroll() {
		if (scrollLocked) return;
		scrollLocked = true;
		lockedY = window.scrollY;
		scroller?.stop();
		const root = document.documentElement;
		if (window.innerWidth - root.clientWidth > 0) root.style.overflowY = 'scroll';
		const body = document.body.style;
		body.position = 'fixed';
		body.top = `${-lockedY}px`;
		body.left = '0';
		body.right = '0';
	}

	function unlockScroll() {
		if (!scrollLocked) return;
		const body = document.body.style;
		body.position = body.top = body.left = body.right = '';
		document.documentElement.style.overflowY = '';
		// Lenis first: while stopped it clips the root, and a clipped root
		// cannot be scrolled back to where it was.
		scroller?.start();
		window.scrollTo(0, lockedY);
		scroller?.jump(lockedY);
		lastY = lockedY;
		scrollLocked = false;
	}

	$effect(() => {
		if (!aboutOverlay.open) return;
		lockScroll();
		return unlockScroll;
	});

	onNavigate(async (navigation) => {
		// Leaving the app entirely — the veil would just flash before the
		// browser's own paint.
		if (navigation.willUnload) return;
		// Same-page hash links swap no content.
		if (navigation.to?.url.pathname === navigation.from?.url.pathname) return;
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		armed = true;
		// The `from` state has to be committed before the `to` state is set, or
		// there is nothing to interpolate and the frost snaps on. `tick()` gets
		// the class into the DOM; reading a layout property then forces the style
		// flush. Deliberately not `requestAnimationFrame` — that never fires in a
		// background tab, which left the veil armed at blur(0) and stuck there.
		await tick();
		void veilEl?.offsetHeight;
		active = true;

		// SvelteKit holds the DOM swap until this resolves, so the new page is
		// only ever revealed from behind a fully frosted veil.
		return new Promise((resolve) => setTimeout(resolve, VEIL_IN_MS));
	});

	// Fires once the incoming page has rendered — including on first load, where
	// nothing is armed and this is a no-op.
	afterNavigate(() => {
		// Both happen while the content is still covered, so the reader never
		// sees the jump. Lenis caches the document height, so a page of a
		// different length has to be re-measured or the scroll limit is wrong
		// until the next resize.
		if (scrollLocked) {
			// Arrived with the about overlay still open: the new page is pinned
			// at its top, and that is where the release puts it back.
			lockedY = 0;
			document.body.style.top = '0px';
		}
		scroller?.toTop();
		scroller?.resize();
		lastY = 0;
		scrollState.chromeHidden = false;
		active = false;
		// Hold the element on screen until the clearing ramp has finished, then
		// drop the filter entirely. Skipped if another navigation re-armed it.
		setTimeout(() => {
			if (!active) armed = false;
		}, VEIL_OUT_MS);
	});
</script>

<svelte:window onscroll={handleScroll} />

<svelte:head>
	<title>{settings?.name ?? 'Mason Tobia'}</title>
</svelte:head>

<Nav
	name={settings?.name}
	revealed={entrance.revealed}
	away={scrollState.chromeHidden}
	bloom={navBloom}
	bind:el={navEl}
/>

<main class="page" class:leaving={active} data-home={isHome}>
	{@render children()}
</main>

{#if !isHome}
	<div class="footer-wrap" class:leaving={active}>
		<Footer
			wordmark={settings?.footerWordmark}
			wordmarkAsset={settings?.footerWordmarkAsset}
			iconDefault={settings?.themeIconFooterDefault ?? settings?.themeIconDefault}
			iconAlt={settings?.themeIconFooterAlt ?? settings?.themeIconAlt}
		/>
	</div>
{/if}

<MusicPlayer
	tracks={settings?.playlist ?? []}
	revealed={entrance.revealed}
	away={scrollState.chromeHidden}
	bloom={playerBloom}
	bind:el={playerEl}
/>

<AboutOverlay content={settings?.aboutContent} contactEmail={settings?.contactEmail} />

<Cursor />

<div class="veil" class:armed class:active bind:this={veilEl} aria-hidden="true"></div>

<!-- The intro's curtain: the other theme's colour over the whole page, the
     mark alone above it (its z-index 200 clears this 100). Only shown when
     app.html has put it up; the intro shrinks it into the mark and drops it. -->
<div class="curtain" bind:this={curtainEl} aria-hidden="true"></div>

<style>
	/* Same geometry as the theme transition's disc: a circle big enough to
	   cover any viewport at scale 1, centred where the mark is. */
	.curtain {
		display: none;
		position: fixed;
		top: 50%;
		left: 50%;
		width: 200vmax;
		height: 200vmax;
		margin: -100vmax 0 0 -100vmax;
		border-radius: 50%;
		background: var(--bg-other);
		z-index: 100;
		pointer-events: none;
		will-change: transform;
	}

	:global(html[data-intro='pending']) .curtain {
		display: block;
	}

	/* Above the page content, below the two pieces of persistent chrome — the
	   music player (30) and the nav (50). Those stay sharp while the content
	   swaps underneath, which is what makes the change read as one page
	   rearranging itself rather than a whole new document arriving. */
	/* The content's own fade is what actually carries the transition. The veil
	   alone could not: its wash is `--bg`, the same colour as the page, so over
	   the large empty areas of a sparse dark page it changed nothing and the
	   whole thing read as an instant load. Opacity is visible whatever is
	   underneath, and on a wrapper it is compositor-only, so fading a
	   20,000px gallery costs nothing. The veil's blur rides on top of it and
	   supplies the glass character while the content is still visible. */
	.page,
	.footer-wrap {
		opacity: 1;
		transition: opacity 520ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.page.leaving,
	.footer-wrap.leaving {
		opacity: 0;
		transition-duration: 380ms;
		transition-timing-function: cubic-bezier(0.6, 0, 0.35, 1);
	}

	@media (prefers-reduced-motion: reduce) {
		.page,
		.footer-wrap {
			transition: none;
		}
	}

	.veil {
		position: fixed;
		inset: 0;
		z-index: 25;
		pointer-events: none;
		/* No filter and nothing painted at rest, so a reader who is just
		   scrolling never pays for a viewport-sized compositing pass. */
		visibility: hidden;
		background-color: transparent;
	}

	/* On screen, but doing nothing yet — this is the `from` state the ramp
	   interpolates out of. */
	.veil.armed {
		visibility: visible;
		/* prefixed first — see the note on --pill-blur in tokens.css */
		-webkit-backdrop-filter: blur(0px);
		backdrop-filter: blur(0px);
		/* Uncovering: quintic ease-out, so the new page is legible early and the
		   last of the frost lifts off it. */
		transition:
			background-color 520ms cubic-bezier(0.22, 1, 0.36, 1),
			backdrop-filter 520ms cubic-bezier(0.22, 1, 0.36, 1),
			-webkit-backdrop-filter 520ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.veil.armed.active {
		background-color: var(--veil-bg);
		/* prefixed first — see the note on --pill-blur in tokens.css */
		-webkit-backdrop-filter: blur(var(--veil-blur));
		backdrop-filter: blur(var(--veil-blur));
		/* Matches VEIL_IN_MS: the cover has to be complete before the DOM swaps,
		   or the reader sees the old page cut to the new one. */
		transition-duration: 380ms;
		transition-timing-function: cubic-bezier(0.6, 0, 0.35, 1);
	}

	@media (prefers-reduced-motion: reduce) {
		.veil {
			transition: none;
		}
	}

	.page {
		min-height: 100vh;
		/* Figma places the first block of content at y=235 on desktop and
		   y=102 on mobile, measured from the top of the page. */
		padding: var(--content-top) var(--page-pad-x) 0;
	}

	.page[data-home='true'] {
		min-height: 100vh;
		height: 100vh;
		overflow: hidden;
		padding: 0;
	}

	:global(body:has([data-home='true'])) {
		overflow: hidden;
	}
</style>
