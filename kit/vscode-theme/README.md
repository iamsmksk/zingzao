# ZingZao theme for VS Code

**ZingZao**: black backgrounds, grey and white text, gold accents. Original
palette and styling only.

## 1. Colours (official and safe)

This folder's `.vscode/settings.json` already paints VS Code in ZingZao colours
when you open the kit, with nothing to install.

To use ZingZao in every folder: Command Palette > `Extensions: Install from VSIX...` >
pick `zing-theme-2.0.0.vsix`, then Ctrl+K Ctrl+T > **ZingZao**.
Turn the folder colours off or on again: `python3 tools/vscode_theme.py off` / `zing`.

**What VS Code can show by itself:** colours only, meaning backgrounds,
borders, selection, syntax colours and the terminal palette. A theme
**cannot** add glow, animation or custom fonts.

## 2. ZingZao Glow (optional CSS injection)

`zing-glow.css` adds a soft gold horizon, faint scanlines with a slow sweep, a
gentle text glow, a glowing gold cursor and current-line marker, a travelling
gold light on the editor edge, and gold uppercase tab lettering.

VS Code doesn't support this officially, so it needs a CSS-injection extension
that patches VS Code's files. VS Code then warns that the installation
"appears to be corrupt" (choose "Don't show again"). It can break after VS Code
updates; re-apply or roll back then.

1. Install **Custom UI Style** (extension id `subframe7536.custom-ui-style`).
2. Install the fonts in `practice/fonts/` (double-click each .ttf > Install).
3. Add to your user settings (use the real path of your kit folder):

```json
"custom-ui-style.external.imports": [
  "file:///C:/Users/you/Documents/zingzao-lessons/vscode-theme/zing-glow.css"
]
```

   Mac/Linux: `"file:///Users/you/Documents/zingzao-lessons/vscode-theme/zing-glow.css"`.
4. Command Palette > `Custom UI Style: Reload`.

To undo: Command Palette > `Custom UI Style: Rollback`, then remove that line.
