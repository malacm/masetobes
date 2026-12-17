import type { Action } from 'svelte/action';

/**
 * Gives a video's connection and decoder back when its element leaves the page.
 *
 * Moving between projects swaps the content without reloading the document, so
 * a removed `<video>` is only freed when the garbage collector gets to it — and
 * until then it still holds its network connection and its decoder. Browsers
 * cap both (Safari hardest of all), so after a few projects the videos furthest
 * down the next page were refused and stayed blank until a refresh. Emptying
 * the element is the documented way to release them immediately.
 */
export function releaseVideo(video: HTMLVideoElement) {
	video.pause();
	video.removeAttribute('src');
	video.load();
}

export const releaseOnDestroy: Action<HTMLVideoElement> = (video) => ({
	destroy: () => releaseVideo(video)
});
