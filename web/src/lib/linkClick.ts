/**
 * Whether a click on an in-app link should be handled by the app (Q90). A modified or non-primary
 * click (Ctrl/Cmd for a new tab, Shift for a new window, Alt to download, a middle click) is left to
 * the browser, which is the whole point of rendering navigation as real `<a href>` links.
 */
export function isPlainLeftClick(e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}
