/** The one shape of every coloured tile (founder, 26 Dec 2026): a soft superellipse, |x|^n + |y|^n = 1, sides curved all the way, no flat part. */
const n = 3.7;
const at = (v: number) => (30 + 30 * Math.sign(v) * Math.abs(v) ** (2 / n)).toFixed(2);
export const TILE_PATH = `M${Array.from({ length: 120 }, (_, i) => { const a = (i * Math.PI) / 60; return `${at(Math.cos(a))} ${at(Math.sin(a))}`; }).join("L")}Z`;
export const TILE_MASK = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><path d="${TILE_PATH}"/></svg>`)}") center / 100% 100% no-repeat`;
