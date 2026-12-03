/**
 * In-memory per-visit seed used for default randomized product ordering.
 * A fresh page load or full browser refresh creates a new seed, while in-app
 * navigation, re-renders, filter toggles, and pagination keep the same seed.
 */
function createSeed() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

let currentVisitSeed = createSeed();

/** Return the active random seed for this browser visit. */
export function getVisitSeed() {
  return currentVisitSeed;
}

/** Rotate the visit seed (intended for tests simulating a full refresh). */
export function resetVisitSeed(nextSeed) {
  currentVisitSeed = nextSeed || createSeed();
  return currentVisitSeed;
}
