import path from 'node:path';

import type { Chroot } from '../../lib/chroot.ts';
import { INSTALLER_DIR } from '../../config.ts';
import type { Config } from '../../config.ts';
import { InstallError } from '../../lib/run.ts';

const ASSETS = path.join(INSTALLER_DIR, 'assets');


// ========================================================================= //
//                                 BRANDING                                  //
// ========================================================================= //

/**
 * The dconf files (wallpaper, accent colour, Ptyxis profile ...) are
 * installed with the other defaults; this puts the files they point to
 * in place.
 */
export async function applyBranding(ch: Chroot, c: Config): Promise<void> {
  const d = c.desktop;

  if (d.wallpaper !== null) {
    ch.copy(d.wallpaper, 'usr/share/backgrounds/vivienneos/vivienneos.png');
  }

  // ** Login screen logo ** //
  if (d.login_logo !== null) {
    ch.copy(d.login_logo, 'usr/share/pixmaps/vivienneos-logo.png');
    ch.copy(path.join(ASSETS, 'dconf', '99-vivienneos-settings'),
      'usr/share/gdm/dconf/99-vivienneos-settings');
    if (ch.exists('usr/share/gdm/generate-config')) {
      await ch.sh('/usr/share/gdm/generate-config');
    }
  }

  // ** Terminal ** //
  if (d.terminal === 'ptyxis') {
    if (!ch.exists('usr/share/applications/org.gnome.Ptyxis.desktop')) {
      throw new InstallError('desktop.terminal is "ptyxis", but Ptyxis ' +
        'isn\'t installed: add ptyxis to packages.install');
    }
    for (const f of ['xdg-terminals.list', 'gnome-xdg-terminals.list']) {
      ch.write(`etc/xdg/${f}`, 'org.gnome.Ptyxis.desktop\n');
    }
    await ch.sh('update-alternatives --set x-terminal-emulator ' +
      '/usr/bin/ptyxis');
  }

  // ** Files right-click menu ** //
  if (d.files_addon) {
    const status = await ch.read('dpkg-query -W -f \'${db:Status-Status}\' ' +
      'python3-nautilus 2>/dev/null || true');
    if (status !== 'installed') {
      throw new InstallError('desktop.files_addon needs python3-nautilus ' +
        'in packages.install');
    }
    ch.copy(path.join(ASSETS, 'nautilus', 'vivienneos-open-in-ptyxis.py'),
      'usr/share/nautilus-python/extensions/vivienneos-open-in-ptyxis.py');
  }
}
