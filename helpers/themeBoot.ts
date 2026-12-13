/**
 * Resolves the theme before first paint (pages/_document.tsx) so a dark-mode
 * user never sees a light flash. Light unless the user explicitly chose dark
 * or system; hooks/useTheme keeps the attribute in sync afterwards. It is the only inline script the app ships, and the
 * Content-Security-Policy in next.config.js allows it by its sha256: change
 * this text and that hash together (helpers/themeBoot.test.ts checks).
 */
export const THEME_BOOT = `(function(){try{var p=localStorage.getItem("walleto:theme")||"light";var d=p==="dark"||(p==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light"}catch(e){}})()`;
