# VivienneOS installer

Builds a VivienneOS USB stick from the official Debian 13 Live GNOME ISO. The boot menu, the `user` and `admin` accounts, the desktop and apps, and the branding are all built into the system image, so the stick is ready when the installer finishes. Nothing needs setting up on first boot.

The installer downloads Debian itself and checks it against Debian's published checksums. Nothing from an existing stick or backup image is used.

**It erases the whole target disk.** Before writing anything it shows you the disk and waits for you to type its name, and it only accepts USB and SD disks unless you tell it otherwise.

## Quick start

You need a 64-bit x86 Linux PC with Node.js 24 or newer, about 25 GB of free space, an internet connection, and a USB stick of 32 GB or more. Section 1 has the details.

1. Plug in the stick and run `lsblk -d -o NAME,SIZE,TRAN,MODEL,SERIAL`. The stick is the `usb` disk of the stick's size, for example `sdb`. Section 2 has a safer way to find it.
2. Run the installer with `/dev/` and that name:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/seanpmaxwell/VivienneOS-Installer/main/install.sh | bash -s -- /dev/sdb
   ```

3. It asks for your `sudo` password, checks your PC and the stick, then shows the stick and asks you to type its name. The build takes 30–60 minutes.
4. Boot from the stick and log in as `user` or `admin`. The default password is `vivi`.

## Why VivienneOS

I love the stability and snappiness of Debian Live, but plain Debian Live is a throwaway demo session. VivienneOS turns the same stick into a personal computer you can carry, update safely, and use as your daily.

- **It keeps your stuff.** Files, settings and apps survive a reboot. A Private session mode forgets anything new at shutdown.
- **It's safe to own.** You get separate user and admin accounts with passwords. The disk-erasing installer is removed, and a firewall is on by default.
- **Updates can't brick it.** The kernel is held, the boot image is checked after every update, and a backup boot image is kept.
- **It boots well on real PCs.** Secure Boot works, the menu is readable on 4K screens, and there's an option to turn off the discrete GPU on laptops.
- **It's friendlier.** The desktop feels closer to Windows, with Flathub apps preinstalled, Ptyxis as the terminal, and the Vivi branding.

The full list of changes is in "What's different from Debian Live" near the end.

---

## 1. What you need

| | |
|---|---|
| PC | Any 64-bit x86 (amd64) Linux PC, including one running from a live stick. ARM PCs (e.g. Apple Silicon) can't build it |
| Node.js | 24 or newer (`node --version`) |
| Free space | About 25 GB in the build folder: `work/` in the folder you run the installer from, or `--workdir` |
| Internet | For Debian's ISO, updates and Flatpak apps |
| Stick | 32 GB or bigger. **Everything on it is erased** |
| Time | 30–60 minutes, mostly downloads and the stick's write speed |

The installer checks for the tools it needs (`unsquashfs`, `sfdisk`, `mkfs.vfat` …) and tells you how to install any that are missing.

### What it does to your PC

It runs as root because it mounts disk images, runs commands inside the new system (a chroot) and writes the stick. Apart from the stick, it only writes to the build folder.

It never installs anything on your PC. While it sets up the new system it loop-mounts the ISO read-only and mounts `/proc`, `/sys` and your `/dev` inside the build folder. It unmounts all of them when it finishes, fails, or you press Ctrl+C. Pressing Ctrl+C a second time stops at once and can leave them mounted (check with `findmnt`). If the desktop has the stick open, the installer unmounts it, but it never forces an unmount.

It downloads from Debian (`cdimage.debian.org`, `deb.debian.org`, `security.debian.org`) and Flathub. After a good build only Debian's ISO is left in the build folder, so the next build can skip that download.

### Without cloning this repository

`install.sh` downloads the installer from GitHub into a hidden temporary folder, installs its npm dependencies there, runs it, and deletes the folder afterwards, also if it fails or you stop it with Ctrl+C. Find the stick's name first (section 2), then:

```bash
curl -fsSL https://raw.githubusercontent.com/seanpmaxwell/VivienneOS-Installer/main/install.sh | bash -s -- /dev/sdX
```

Everything after `--` goes to the installer, so it takes the same options as in section 3, e.g. `--config my-settings.json` or `--check-config`. It runs in the folder you're in, so relative paths work and the build folder is `./work` there. It uses `sudo` only for building, and reads your answers from the terminal even though the script itself comes through the pipe. `bash <(curl -fsSL …/install.sh) /dev/sdX` works too.

### With a copy of this repository

Once:

```bash
git clone https://github.com/seanpmaxwell/VivienneOS-Installer.git
cd VivienneOS-Installer
npm ci
```

Then run it as in section 3.

## 2. Find the stick's name

Disks are named `/dev/sda`, `/dev/sdb` …, and the names change with what's plugged in. **Picking the wrong one erases that disk**, so look it up every time.

1. With the stick unplugged, list the disks:
   ```bash
   lsblk -d -o NAME,SIZE,TRAN,MODEL,SERIAL
   ```
2. Plug the stick in, wait a few seconds, and run the same command again.

**You should see:** one new line, with `usb` under `TRAN` and roughly the stick's size (a "64 GB" stick shows as about `57.3G`). Its `NAME`, for example `sdb`, is the stick: `/dev/sdb`.

Use the whole disk (`/dev/sdb`), not a partition (`/dev/sdb1`). If the desktop opened the stick in Files, leave it: the installer unmounts it.

## 3. Build the stick

From a copy of this repository, replace `/dev/sdX` with the name from section 2:

```bash
sudo "$(command -v node)" src/run-install.ts /dev/sdX
```

`"$(command -v node)"` passes the full path to your Node.js, so this works when Node comes from nvm or `/usr/local`, which `sudo` doesn't search.

The installer checks everything first, then shows the stick and asks you to confirm:

```
This will ERASE EVERYTHING on /dev/sdb:
    61.5 GB, SanDisk 3.2Gen1, USB, serial 0002241012…
Type sdb to go on, or anything else to stop:
```

Check that the size and model are your stick, then type its name. **You should see:** steps `[3/6]` to `[6/6]`, ending with `/dev/sdb is ready`.

Then eject the stick, boot from it (on most PCs a boot menu key at power on, such as F12), and log in as `user` or `admin`. The default password is `vivi`.

### Safety checks

- Only USB and SD disks are accepted (`--allow-any-disk` overrides this).
- A disk that holds this PC's system, the installer, the build folder or the ISO is always refused, and so is one used as swap or mounted anywhere other than the desktop's own folders for removable drives.
- The stick's size, model and serial are checked again right before erasing, in case it was swapped.
- Every file is read back after copying, and the filesystems are checked.

### Other options

| Option | What it does |
|---|---|
| `--config FILE` | Use your own settings file (section 4) |
| `--iso FILE` | Use a Debian Live GNOME ISO you already have, instead of downloading it (it's still checked) |
| `--image FILE` | Build an image file of `partitions.image_size` instead of writing a stick, e.g. for a virtual machine |
| `--workdir DIR` | Build somewhere with more free space (default `./work`). After a good build only Debian's ISO is left in it; keep it so the next build doesn't download it again |
| `--allow-any-disk` | Accept a target disk that isn't USB or SD |
| `--check-config` | Check the settings and show the boot menu. Builds nothing, needs no `sudo` |
| `--print-config` | Print the default settings |

## 4. Changing future builds

Each build starts again from Debian's ISO, so changes go in these files, not on a stick. Rebuild to get them.

| To change | Edit |
|---|---|
| Apps from Debian | `packages.install` / `packages.remove` in `vivienneos.json` |
| Flatpak apps (Flathub) | `flatpak.apps` in `vivienneos.json` |
| Accounts, passwords, `sudo` | `accounts` in `vivienneos.json` |
| Computer name, time zone, clock, language, keyboard | `system` in `vivienneos.json` |
| Boot menu entries, timeout, options | `boot_menu` in `vivienneos.json` |
| Firewall | `firewall` in `vivienneos.json` |
| Stick partition sizes | `partitions` in `vivienneos.json` |
| GNOME defaults: extensions, accent colour, window buttons, pinned apps, keyboard layouts, Ctrl+Alt+T, Ptyxis profile | `assets/dconf/00-vivienneos` and `assets/dconf/10-vivienneos-look` |
| How Ptyxis shows as "Terminal" (name, icon) | `assets/terminal/vivienneos-terminal-launcher` |
| Login screen logo | `assets/branding/vivienneos-logo.png` |
| Wallpaper, account pictures | `assets/branding/` (keep the file names, or change the paths in `vivienneos.json`) |
| Update scripts on the stick | `assets/scripts/` (`routine-update`, `kernel-update`, `check-boot-image`) |
| Lines added to the end of each new account's `~/.bashrc` and root's (multi-line paste fix) | `assets/bash/bashrc-extra` |
| Guides in each account's `~/Docs` folder (linked on the desktop as "Docs (Please read)") | `assets/docs/` (every file there is copied) |
| Any other file in the system | A folder set as `overlay_dir`: its contents are copied over the system's `/` |
| Anything you'd type on the stick | A script set as `post_install_script`: it runs as root inside the new system, after everything else |
| How the installer works | `src/` (below) |

After any change, check it before building:

```bash
node src/run-install.ts --check-config
```

**You should see:** `Settings OK.`, a summary, and the boot menu. Otherwise it lists every problem at once.

### Your own settings file

Instead of editing `vivienneos.json`, you can keep your changes in a file of your own and leave the defaults alone. Only list what changes:

```json
{
  "system": { "timezone": "Europe/London" },
  "overlay_dir": "overlay",
  "post_install_script": "post-install.sh"
}
```

```bash
node src/run-install.ts --config my-settings.json --check-config
sudo "$(command -v node)" src/run-install.ts --config my-settings.json /dev/sdX
```

The rules:

- Objects merge, lists replace. `"system": { "timezone": … }` keeps the other `system` settings, but a `packages.install` list replaces the whole default list, so copy the defaults and add to them.
- Keys starting with `_` are comments, e.g. `"_note": "…"`.
- A misspelt key is an error, so a typo can't silently do nothing.
- Paths are relative to the settings file.

`examples/` has a starting point: `my-settings.json` (adds a Tetris-like game), `overlay/` (a Firefox policy) and `post-install.sh` (installs a program and makes it the default for text files). Try it with `--config examples/my-settings.json`.

### Settings reference

`node src/run-install.ts --print-config` prints the defaults, which are a good place to see each setting's form.

| Section | What's in it |
|---|---|
| `debian` | Where the ISO comes from (`iso_folder`, and `iso_name` with a `*` for the version; the newest match is used), the package `mirror` and `security_mirror`, `suite`, `components`, and `upgrade` (install all updates during the build) |
| `system` | `hostname`, `timezone`, `hardware_clock` (`local` for dual boot with Windows, or `utc`), `locale`, and `keyboard` (`layout`, `variant`; this also sets GNOME's layouts). `null` for `hostname`, `locale` or `keyboard.layout` keeps Debian's default |
| `packages` | `install`, `no_recommends` (installed without recommended extras) and `remove` (purged if installed) |
| `flatpak` | `remotes` (`name`, `url`) and `apps`, installed system-wide from the first remote |
| `accounts` | One entry per account: `name`, `full_name` (defaults to the name), either `password` or `password_hash`, `sudo`, `picture` (a PNG under 1 MB, or `null`) and `force_password_change`. At least one account needs `sudo` |
| `boot_menu` | `timeout` in seconds, `default` (an entry's `id`), `gfxmode`, `common_options` (added to every entry), `private_options` (added to every read-only entry), `entries`, and `firmware_settings` (a "Firmware settings" item under Advanced options) |
| `nvidia_off_service` | A service that powers down an NVIDIA card when the boot entry blocks `nouveau`, as "Discrete GPU off" does |
| `firewall` | `enabled`, `incoming` and `outgoing` (`allow`, `deny` or `reject`), and `allow_in` rules (`proto`, `to`, `port`, `comment`). Needs `ufw` in `packages.install` |
| `desktop` | `dconf_defaults` (GNOME default files), `wallpaper` and `login_logo` (PNGs, or `null`), `terminal` (`ptyxis` or `null`; `ptyxis` makes it the default terminal and shows it as "Terminal" with the classic terminal icon), and `files_addon` ("Open in Terminal" and "New Empty File" in the Files right-click menu; needs Ptyxis and `python3-nautilus`) |
| `overlay_dir` | A folder copied over the system's `/`. Its files become root-owned |
| `post_install_script` | A script run as root inside the new system after everything else, with internet. Don't install or remove kernels in it |
| `partitions` | `efi_size`, `live_size`, `persistence_size` (`null` uses the rest of the stick) and `image_size` for `--image`, written like `"512M"` or `"16G"` |

Boot menu entries have `id`, `title`, `persistence` (`read-write` or `read-only`), and optionally `toram`, `options`, and `advanced` (put the entry in the Advanced options submenu). The installer adds `boot=live components persistence`, `persistence-read-only` and `toram=filesystem.squashfs` itself and refuses them in `options`. At least one entry must be `read-write` without `toram`, because `routine-update` and `kernel-update` only run there.

### Passwords

Every account's default password is `vivi`. For a stick you give to someone else, set `password` (or `password_hash`, from `openssl passwd -6`) per account in your settings file, or `"force_password_change": true` so each account must choose a new one at its first login in an entry that saves changes.

A copy of the settings is saved on the stick as `/etc/vivienneos/build-config.json`, without passwords.

### What the installer does, in order

Each step is one file in `src/steps/`, numbered as on screen:

| Step | File |
|---|---|
| 1. Check this PC | `1-check-pc.ts` |
| 2. Check and confirm the stick | `2-check-target.ts` |
| 3. Download, verify and unpack Debian | `3-get-debian.ts` |
| 4. Set up VivienneOS: packages, system, accounts, desktop, branding, your changes, kernel, boot loader | `4-set-up.ts` and `4-set-up/1-…` to `8-…` |
| 5. Compress the system image | `5-compress.ts` |
| 6. Partition, copy, read back | `6-write-stick.ts` |

The stick gets three partitions: `EFI` (FAT32, with Debian's signed shim and GRUB), `LIVE` (ext4, with the kernel, boot image and compressed system) and `persistence` (ext4, where your changes are saved).

After changing `src/`, run `npm run check` (Node.js runs TypeScript without checking it).

## 5. If something goes wrong

| Problem | Fix |
|---|---|
| `Can't build on this PC yet` | It lists what's missing, with install commands. Fix those and run again |
| `isn't a USB or SD disk` | Check the name with section 2. For a disk that really isn't USB or SD, add `--allow-any-disk` |
| `Couldn't unmount` | Something has the stick open. Close any Files or terminal windows on it and run again |
| `has changed since you confirmed it` | The stick was swapped or re-plugged. Nothing was written. Run again |
| Download stopped | Run the same command again: it continues where it stopped |
| `was partly written and won't boot` | Fix the problem shown above it and run again. The stick is fully rewritten |
| `Still mounted from an earlier run` | A previous run was killed. Run the `sudo umount -R …` command it shows |

**Containers** (Docker, Podman) aren't supported. If you try anyway, the container must be rootful and see the USB disk and loop devices, e.g. Docker `--privileged -v /dev:/dev`.

## What's different from Debian Live

With the default settings, a VivienneOS stick differs from the Debian 13 Live GNOME ISO it's built from in these ways. Section 4 says where to change each one.

System and safety:

- Changes are saved on the stick, instead of a throwaway session that resets at every boot.
- There's no automatic login, and no password-less `sudo`.
- Debian's disk-erasing installer (Calamares) is removed, and so is `unattended-upgrades`.
- The ufw firewall is on. It blocks incoming connections, except mDNS, so printers and casting devices are still found.
- The kernel is held. `routine-update` installs updates (Flatpak apps included) and checks the boot image afterwards, `kernel-update` moves to a new kernel, and a backup boot image is kept on the stick.
- GNOME Software's automatic updates are off, since `routine-update` does that job.
- Each account has a `Docs` folder, linked on the desktop as "Docs (Please read)". Its `Maintenance.md` explains when to run `routine-update` and `kernel-update`.
- The computer is named `vivienne` instead of `debian`. The time zone is America/Los_Angeles, and the hardware clock is set to local time for dual booting with Windows.

Boot menu:

- The default entry saves changes. A Private session (read-only) entry forgets everything at shutdown, keeps off the PC's swap and wipes memory.
- Advanced options has Run from RAM, Private session run from RAM, Discrete GPU off (blocks `nouveau` and powers the NVIDIA card off) and Firmware settings.
- The menu runs at 1024×768, so its text is readable on 4K screens. Secure Boot blocks custom fonts.

Accounts:

- There are two accounts instead of "Debian Live user": `user` without `sudo` for everyday use, and `admin` with `sudo`. When `user` needs admin rights, GNOME asks for admin's password.
- Each has a Vivi account picture: blue for `user`, red with a bow for `admin`.

Desktop and apps:

- Desktop icons (Desktop Icons NG), an Applications menu at the top left, and the Extensions app.
- Secrets (password manager), GNOME Tweaks, and Flatpak with Flathub in GNOME Software. VLC comes installed from Flathub.
- Ptyxis replaces GNOME Terminal, which is removed. It shows in the dock and app grid as "Terminal" with the classic terminal icon (its About window still says Ptyxis), opens with Ctrl+Alt+T, and has a "Vivienne" profile (Campbell colours, dark style).
- In Files, right-clicking adds "Open in Terminal" (Ptyxis) and "New Empty File".
- The keyboard layouts are English (US) first, then Japanese (Anthy).
- The pinned apps are Firefox, Files, Text Editor, Terminal, VLC, Secrets and Software.

Look:

- The Vivi wallpaper on the desktop and lock screen, and the VivienneOS wordmark on the login screen.
- A teal accent colour, and minimise and maximise buttons next to close.

## Sharing

Share this folder (the Git repository), never a stick or a backup image of one: those contain personal data, machine IDs and Debian's full system, with its licence obligations. Anyone can build their own stick from this folder.
