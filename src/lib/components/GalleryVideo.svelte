<script lang="ts">
	import { fileUrl } from '$lib/sanity/image';
	import { scrollState } from '$lib/stores/scrollState.svelte';
	import { releaseVideo } from '$lib/actions/releaseMedia';
	import type { SanityFileRef } from '$lib/sanity/types';

	/* One gallery video: reserves its box, plays only while on screen, and
	   gives its connection and decoder back when it leaves. Split out of
	   GalleryItem so a panel can hold several of them, each on its own clock. */
	type Props = {
		file?: SanityFileRef | null;
		/* Reserves the box until the file's own ratio is known. */
		aspectRatio?: number | null;
		/* Set when the video sits on a colour panel: the ratio the panel sizes
		   the footage by until the file reports its own. */
		panelRatio?: number | null;
	};
	const { file = null, aspectRatio = null, panelRatio = null }: Props = $props();

	const videoRef = $derived(file?.asset?._ref ?? null);
	// A slot with no file uploaded yet still reserves its space, so the page
	// keeps the design's rhythm while the footage is being added.
	const isPlaceholder = $derived(!videoRef);

	let videoEl: HTMLVideoElement | undefined = $state();
	let isVisible = $state(false);
	let measuredRatio = $state<number | null>(null);

	// A video with no source has no dimensions, so its grid cell collapses to
	// the 300x150 default and the whole row loses its height. `preload` is
	// still "metadata", so this costs a few header bytes per video rather than
	// the file — enough for the browser to reserve the right box up front.
	const videoSrc = $derived(fileUrl(videoRef));
	// The ratio recorded on the item only reserves space until the file has
	// loaded; after that the file's own ratio wins. A recorded ratio that is
	// even slightly off would otherwise letterbox the footage inside its box.
	const videoRatio = $derived(measuredRatio ?? aspectRatio ?? null);

	// Track whether the video is on screen; playback is decided below.
	$effect(() => {
		if (!videoEl || !videoRef) return;
		// The element is server-rendered, so its metadata can arrive before
		// hydration attaches the listener below — read it now if it already has.
		if (videoEl.readyState >= 1) handleLoadedMetadata();
		const observer = new IntersectionObserver(
			([entry]) => {
				isVisible = entry.isIntersecting;
			},
			{ rootMargin: '200px 0px', threshold: 0 }
		);
		observer.observe(videoEl);
		const el = videoEl;
		return () => {
			observer.disconnect();
			// Hand the connection and decoder back now rather than whenever the
			// element is collected; see actions/releaseMedia.ts.
			releaseVideo(el);
		};
	});

	// Play only while on screen and while the page is not being flung. A video
	// that is decoding costs the compositor frames during a fast scroll — that
	// was the stutter — so it holds its current frame until the scroll settles.
	// Best-effort: works once the video is buffered; a cold start is caught by
	// the oncanplay handler below.
	const shouldPlay = $derived(isVisible && !scrollState.fast);

	$effect(() => {
		if (!videoEl || !videoRef) return;
		if (shouldPlay) {
			// Arrived on screen with nothing loaded — the request was refused or
			// dropped. Ask again before playing.
			if (videoEl.error || videoEl.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) {
				videoEl.load();
			}
			videoEl.play().catch(() => {});
		} else videoEl.pause();
	});

	function handleLoadedMetadata() {
		if (videoEl?.videoWidth && videoEl.videoHeight) {
			measuredRatio = videoEl.videoWidth / videoEl.videoHeight;
		}
	}

	// Fires once the video has loaded enough to start. If it's currently in
	// the viewport, kick off playback — closes the race condition where the
	// IO callback's play() ran before the new src had been applied to the DOM.
	function handleCanPlay() {
		if (shouldPlay && videoEl?.paused) {
			videoEl.play().catch(() => {});
		}
	}

	/* One more try for a file that failed outright — a dropped connection
	   should not leave a hole in the page. */
	let retried = false;
	function retry() {
		if (retried) return;
		retried = true;
		setTimeout(() => videoEl?.load(), 1500);
	}
</script>

{#if isPlaceholder}
	<div
		class="placeholder"
		style:aspect-ratio={aspectRatio ?? panelRatio ?? 1.5}
		style:--ratio={panelRatio ? (aspectRatio ?? panelRatio) : undefined}
	>
		<span>video</span>
	</div>
{:else}
	<video
		bind:this={videoEl}
		src={videoSrc ?? undefined}
		style:aspect-ratio={videoRatio ?? undefined}
		style:--ratio={panelRatio ? (videoRatio ?? panelRatio) : undefined}
		muted
		loop
		playsinline
		preload="metadata"
		onloadedmetadata={handleLoadedMetadata}
		oncanplay={handleCanPlay}
		onerror={retry}
	></video>
{/if}

<style>
	/* Fills its grid cell; height follows the intrinsic aspect ratio. On a
	   panel, GalleryItem sizes it instead. */
	video {
		width: 100%;
		height: auto;
		object-fit: contain;
	}

	.placeholder {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		border: 1px dashed var(--rule);
		border-radius: var(--pill-radius);
		color: var(--fg);
		opacity: 0.45;
		font-size: 1rem;
		letter-spacing: var(--track-tight);
		text-transform: lowercase;
	}
</style>
