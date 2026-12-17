/**
 * Whether the page is currently being flung. Set by the smooth scroller, read
 * by anything whose per-frame work competes with painting a fast scroll —
 * today that is the gallery videos, which pause while this is true.
 */
function createScrollState() {
	let fast = $state(false);
	/* True while the reader is travelling down a page: the nav and the music
	   player step out of the way, and come back on the first scroll up. Set
	   by the site layout, which owns the scroll listener. */
	let chromeHidden = $state(false);

	return {
		get fast() {
			return fast;
		},
		set fast(value: boolean) {
			fast = value;
		},
		get chromeHidden() {
			return chromeHidden;
		},
		set chromeHidden(value: boolean) {
			chromeHidden = value;
		}
	};
}

export const scrollState = createScrollState();
