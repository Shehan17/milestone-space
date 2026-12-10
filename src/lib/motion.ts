/**
 * Transition lengths. Animations stay short (150 ms) and are switched off when Windows asks for
 * less motion ("Animation effects" off), since Svelte transitions don't follow the CSS media query.
 * The setting is followed live: turning it on or off applies to the next transition.
 */
let reduced = false;
if (typeof window !== "undefined") {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  reduced = query.matches;
  query.addEventListener("change", (e) => (reduced = e.matches));
}

/** `duration` in milliseconds, or 0 when reduced motion is on. */
export function ms(duration = 150): number {
  return reduced ? 0 : duration;
}

/** For things leaving (a dialog closing): a little quicker than they came in. */
export function msOut(): number {
  return ms(120);
}
