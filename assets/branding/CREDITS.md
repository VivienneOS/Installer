# VivienneOS branding: files and credits

| File | What it is | Made with |
|---|---|---|
| `vivienneos-source-5504x3072.png` | Wallpaper art without the wordmark | Generated with Nano Banana Pro from the VivienneOS mascot artwork (Vivi), with Debian 13's default wallpaper as a style reference. No Debian artwork or logo is copied into it |
| `vivienneos.png` | Wallpaper, 3840×2160, with the wordmark | `add-logo.py` (crops the source to 16:9, scales it, adds the wordmark) |
| `vivi-avatar.png` | `user`'s account picture (blue), 512×512 | Cropped from the source image |
| `vivi-avatar-admin.png` | `admin`'s account picture (red dress, bow), 512×512 | Edited from `vivi-avatar.png` with Nano Banana Pro. Keep a copy here |
| `vivienneos-logo.png` | Login screen logo, transparent | Wordmark in cream `#F3E6C8` |
| `previews/` | Mockups used to choose the logo position | |
| `old/` | Earlier, rejected wallpaper attempts, some built from Debian's `desktop-base` artwork. Not used | |

- **Vivi** is the VivienneOS mascot: a faceless cartoon girl, loosely based on a real child. Keep her faceless.
- **Wordmark font:** Inter Display (SemiBold for "Vivienne", Light for "OS"), by Rasmus Andersson, under the SIL Open Font License 1.1, which allows using it in images and logos.
- **Generated images:** before publishing VivienneOS, check the image generator's terms for commercial use and redistribution of its output.
- **Rebuild the wallpaper:** `python3 add-logo.py vivienneos-source-5504x3072.png` (needs Pillow and the Inter fonts).

## Terminal icon

Ptyxis shows as "Terminal" with the terminal icon from the GNOME Project's [GNOME Terminal](https://gitlab.gnome.org/GNOME/gnome-terminal) app, made by the GNOME design team. It isn't kept in this folder: each build takes it from Debian's `gnome-terminal` package (which is then not installed) and saves it as `vivienneos-terminal.svg`, with that package's copyright file in `/usr/share/doc/vivienneos-terminal-icon/copyright`. Debian lists the package, icons included, as GPL-3+, and GNOME's app icons are generally CC-BY-SA; either way, keep this credit and share any changed version of the icon under the same licence. The app is Ptyxis, and isn't GNOME Terminal, so don't call it that.
