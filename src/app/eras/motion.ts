export const prefersReducedMotion = () => typeof window !== "undefined"
  && (document.documentElement.dataset.reduceEffects === "true" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
