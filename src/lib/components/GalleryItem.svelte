<script lang="ts">
	import { imageUrl, imageSrcset, imageAspectRatio } from '$lib/sanity/image';
	import { svgEntrance } from '$lib/animations/svgEntrance';
	import GalleryVideo from './GalleryVideo.svelte';
	import type { GalleryItem } from '$lib/sanity/types';

	type Props = { item: GalleryItem };
	const { item }: Props = $props();

	const isVideo = $derived(item.type === 'video');
	/* Framed videos sit centred on a flat colour panel rather than filling the
	   slot — the Figma "video in a background" treatment. `landscape` is the
	   3:2 panel drawn for browser recordings, `portrait` the 3:4 one for phone
	   recordings; the panel colour defaults to the cream in the designs. */
	const frame = $derived(isVideo && item.frame && item.frame !== 'none' ? item.frame : null);
	const frameColor = $derived(item.frameColor?.trim() || undefined);
	// Ratio used for a placeholder inside a panel when none is recorded on the
	// item: the recordings in the designs are ~1.84 (browser) and ~0.58 (phone).
	const frameDefaultRatio = $derived(frame === 'portrait' ? 0.58 : frame === 'row' ? 0.5625 : 1.84);

	/* `row` is the landscape panel with several phone recordings standing side
	   by side on it — the Figma has three. Each is its own video, playing on
	   its own. With nothing uploaded yet the three slots are still drawn. */
	const ROW_SLOTS = 3;
	const rowVideos = $derived(
		frame === 'row'
			? item.videos?.length
				? item.videos
				: Array.from({ length: ROW_SLOTS }, (_, i) => ({
						_key: `slot-${i}`,
						_type: 'file' as const,
						asset: undefined
					}))
			: []
	);

	const imgSrc = $derived(!isVideo ? imageUrl(item.image, { width: 1600 }) : null);
	const imgSrcset = $derived(!isVideo ? imageSrcset(item.image) : undefined);
	// Reserve the image's box on first render. Without this the gallery has no
	// height until the images arrive, which both shifts the layout and makes
	// every scroll measurement taken at mount wrong.
	const imgRatio = $derived(item.aspectRatio ?? imageAspectRatio(item.image));
	const imgSizes = $derived(item.layout === 'full' ? '100vw' : '(max-width: 768px) 100vw, 50vw');

	/* Images below the fold start lazy, so the top of the page is not competing
	   with them, and are then all asked for shortly after — without waiting for
	   the reader to scroll near each one. Native lazy loading decides for itself
	   when an image is "near", and after a move between projects (the page
	   swapped behind the veil, the scroll reset to the top) Safari could leave
	   the ones furthest down unrequested until a refresh. Once this flips, no
	   image depends on that decision. */
	const EAGER_AFTER_MS = 1200;
	let eager = $state(false);

	$effect(() => {
		const timer = setTimeout(() => (eager = true), EAGER_AFTER_MS);
		return () => clearTimeout(timer);
	});

	/* One more try for a file that failed outright — a dropped connection
	   should not leave a hole in the page. */
	let retried = false;
	function retry(e: Event) {
		if (retried) return;
		retried = true;
		const el = e.currentTarget as HTMLImageElement;
		setTimeout(() => {
			const src = el.src;
			el.src = '';
			el.src = src;
		}, 1500);
	}
</script>

<figure class="gallery-item" data-layout={item.layout}>
	{#if frame === 'row'}
		<div class="frame" data-frame="row" style:--frame-bg={frameColor} style:--count={rowVideos.length}>
			{#each rowVideos as video (video._key)}
				<GalleryVideo file={video} panelRatio={frameDefaultRatio} />
			{/each}
		</div>
	{:else if frame}
		<div class="frame" data-frame={frame} style:--frame-bg={frameColor}>
			<GalleryVideo file={item.video} aspectRatio={item.aspectRatio} panelRatio={frameDefaultRatio} />
		</div>
	{:else if isVideo}
		<GalleryVideo file={item.video} aspectRatio={item.aspectRatio} />
	{:else if item.svgMarkup}
		<!-- Inline so the entrance can move the shapes inside it. The box is
		     reserved from the asset's own ratio, as for an image. -->
		<div class="inline-svg" style:aspect-ratio={imgRatio ?? undefined} use:svgEntrance>
			<!-- Cleaned server-side before it is trusted here: server/inlineSvg.ts -->
			{@html item.svgMarkup}
		</div>
	{:else if imgSrc}
		<img
			src={imgSrc}
			srcset={imgSrcset}
			sizes={imgSizes}
			style:aspect-ratio={imgRatio ?? undefined}
			alt={item.caption ?? ''}
			loading={eager ? 'eager' : 'lazy'}
			decoding="async"
			onerror={retry}
		/>
	{/if}
	{#if item.caption}
		<figcaption>{item.caption}</figcaption>
	{/if}
</figure>

<style>
	.gallery-item {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	/* Media fills its grid cell; height follows the intrinsic aspect ratio.
	   (Videos carry the same rule in GalleryVideo.) */
	img {
		width: 100%;
		height: auto;
		object-fit: contain;
	}

	.inline-svg {
		width: 100%;
	}

	.inline-svg :global(svg) {
		display: block;
		width: 100%;
		height: 100%;
		/* The blur on arriving shapes would otherwise be clipped to the
		   artwork's box at its edges. */
		overflow: visible;
	}

	/* The panel behind a framed video. Its proportions come straight from the
	   Figma frames: 1400×929 (desktop, full width) and 382×251 (mobile) for
	   the landscape panel, 690×929 and 382×509 for the portrait one — 3:2 and
	   3:4 to within a few pixels, and the same at both breakpoints, so the
	   panel scales with whatever column span it is given. */
	.frame {
		/* Size containment: the panel's height comes from its aspect ratio and
		   nothing else, so footage that doesn't match the panel's orientation
		   is fitted inside it rather than stretching it. It also makes cqw/cqh
		   available to the children below. */
		container-type: size;
		display: grid;
		place-items: center;
		width: 100%;
		background: var(--frame-bg, #f1f0e8);
	}

	.frame[data-frame='landscape'],
	.frame[data-frame='row'] {
		aspect-ratio: 3 / 2;
	}

	.frame[data-frame='portrait'] {
		aspect-ratio: 3 / 4;
	}

	/* The recording is sized relative to the panel, again from Figma: the
	   browser capture is 918 of the 1400px panel, the phone capture 290 of
	   690px. Corner radii are fixed: 10px on a browser capture, 20px on a
	   phone capture, at every breakpoint. */
	.frame[data-frame='landscape'] {
		--fit-w: 65.6cqw;
		--fit-h: 85cqh;
		--radius: 10px;
	}

	.frame[data-frame='portrait'] {
		--fit-w: 42cqw;
		--fit-h: 85cqh;
		--radius: 20px;
	}

	.frame > :global(video),
	.frame > :global(.placeholder) {
		/* Design width, unless that would push the footage past the panel's
		   edges — then it is scaled down to fit, keeping its own ratio. */
		width: min(var(--fit-w), calc(var(--fit-h) * var(--ratio, 1.84)));
		border-radius: var(--radius);
	}

	.frame > :global(video) {
		/* Clip the footage to the rounded corners rather than letting the
		   element's box show square behind them. Cover, not contain: until the
		   file's own ratio is known the box may not match it, and a crop is
		   less visible on the panel than a letterbox. */
		overflow: hidden;
		object-fit: cover;
		background: transparent;
	}

	/* The recording lifts off the panel. Each shadow is the one on its Figma
	   layer. The phone capture's is a drop-shadow *filter* there, but it is
	   drawn here as a box shadow: a filter on a playing video has to be
	   re-run on every frame the video decodes, which takes the footage off
	   the compositor's fast path and showed up as an occasional hitch while
	   scrolling past. Around an opaque rounded rectangle the two render the
	   same shadow. */
	.frame[data-frame='landscape'] > :global(video) {
		box-shadow: 0 4px 4px 0 rgba(0, 0, 0, 0.25);
	}

	.frame[data-frame='portrait'] > :global(video),
	.frame[data-frame='row'] > :global(video) {
		box-shadow: 0 4.623px 4.623px 0 rgba(0, 0, 0, 0.25);
	}

	/* Several phone recordings in a row on the landscape panel. From the Dome
	   frame, as shares of the panel: each recording is 20.1% wide and 9:16,
	   they stand 7% apart, and the group is centred. The numbers are for
	   three; with more, the recordings and the gaps narrow together so the
	   row always fits. Corners scale with the panel — a fixed 20px would
	   swallow a 77px-wide recording on a phone. */
	.frame[data-frame='row'] {
		--shrink: min(1, 3 / var(--count, 3));
		--fit-w: calc(20.1cqw * var(--shrink));
		--fit-h: 85cqh;
		--radius: 1.15cqw;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: calc(7.04cqw * var(--shrink));
	}

	.frame[data-frame='row'] > :global(*) {
		flex: none;
	}

	/* The dashed slot marker is drawn for the dark page; on the light panel it
	   needs a dark stroke to be seen at all. */
	.frame > :global(.placeholder) {
		border-color: rgba(35, 31, 32, 0.35);
		color: #231f20;
	}

	figcaption {
		font-size: 14px;
		color: var(--fg);
	}
</style>
