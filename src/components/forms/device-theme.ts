/** Run before paint on a public address with no signed-in settings: the page follows the visitor's device, light or dark. */
export const followDeviceTheme = "(function(){var d=document.documentElement,m=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';d.dataset.theme=m;d.classList.toggle('dark',m==='dark')})()";
