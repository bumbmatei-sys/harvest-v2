/**
 * Remembers the last tap on a button marked `data-early-tap` when it lands before the app is ready to take it. Runs in <head>, before any app
 * script; `EarlyTap` plays it once. Any later tap anywhere replaces the memory, so only the last thing tapped can ever happen.
 */
export const earlyTapBootstrap = `(function(){if(window.__harvestTap!==undefined)return;window.__harvestTap=null;document.addEventListener("click",function(e){var b=e.target&&e.target.closest&&e.target.closest("[data-early-tap]");var early=b&&!b.__tapReady;window.__harvestTap=early?{el:b,at:Date.now(),path:location.pathname+location.search}:null;if(early&&b.type==="submit"&&b.form)e.preventDefault()},true);window.addEventListener("pagehide",function(){window.__harvestTap=null})})()`;

/** An older tap is forgotten: by then the person no longer expects it. */
export const EARLY_TAP_MS = 5000;
