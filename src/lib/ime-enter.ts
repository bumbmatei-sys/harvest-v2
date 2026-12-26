/**
 * Enter that only picks a character while typing Chinese, Japanese or Korean is not a key press for the app: it must not save, send or submit. Stopped
 * once, before any handler; the input method still receives it. `keyCode` 229 covers browsers that report the picking Enter after composition ended.
 * Run in the head, so it is listening before anything else is.
 */
export const imeEnterBootstrap = `(function(){if(window.__harvestIme)return;window.__harvestIme=true;window.addEventListener("keydown",function(e){if(e.key==="Enter"&&(e.isComposing||e.keyCode===229))e.stopImmediatePropagation()},true)})()`;
