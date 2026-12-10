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
