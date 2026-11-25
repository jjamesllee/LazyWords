export const FLYOUT_CSS = `
.lw-flyout{box-sizing:border-box;position:fixed;pointer-events:none;user-select:none;direction:ltr;text-align:left;font:400 11px/1.25 system-ui,sans-serif;color:#182230;background:#fff;border:1px solid #dbe1eb;border-radius:7px;padding:3px;box-shadow:0 4px 14px #14223b20;overflow:hidden}
.lw-flyout ol{display:flex;flex-direction:row;flex-wrap:nowrap;list-style:none;gap:2px;padding:0;margin:0;min-width:0}
.lw-flyout li{box-sizing:border-box;display:flex;align-items:center;min-width:0;flex:1 1 auto;min-height:22px;padding:3px 6px;margin:0;border:0;border-radius:4px;color:inherit;white-space:nowrap;font:inherit}
.lw-flyout li[aria-current=true]{background:#eaf0ff;color:#254cbe}
.lw-flyout .lw-word{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lw-flyout .lw-stem{opacity:.65}
.lw-flyout strong{font-weight:650}
@media(prefers-color-scheme:dark){.lw-flyout{background:#202733;color:#e8edf5;border-color:#3a4556;box-shadow:0 4px 14px #0004}.lw-flyout li[aria-current=true]{background:#304675;color:#e4ecff}}
`;

export function flyoutBounds(wordLeft: number, lineTop: number, lineHeight: number, count: number, viewportWidth: number, viewportHeight: number) {
  const width = Math.min(count * 96 + 8, 320, viewportWidth - 16), top = lineTop + lineHeight + 4;
  const height = 30;
  if (count < 1 || width < 100 || top < 0 || top + height > viewportHeight - 8) return null;
  return { left: Math.max(8, Math.min(wordLeft, viewportWidth - width - 8)), top, width };
}
