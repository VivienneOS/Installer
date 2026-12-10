import fs from 'node:fs';
import path from 'node:path';

import type { Config } from '../config.ts';
import { Chroot, inChroot } from '../lib/chroot.ts';
import type { StickFiles } from './6-write-stick.ts';
import { installPackages, setUpApt } from './4-set-up/1-packages.ts';
import { installTools, lockDown, setUpSystem } from './4-set-up/2-system.ts';
import { createAccounts } from './4-set-up/3-accounts.ts';
import {
  installFlatpaks, setDconfDefaults, setUpFirewall,
} from './4-set-up/4-desktop.ts';
import { applyBranding } from './4-set-up/5-branding.ts';
import { applyCustom } from './4-set-up/6-your-changes.ts';
import { prepareKernel } from './4-set-up/7-kernel.ts';
import {
  cleanImage, fetchBootLoader, packageList, saveBuildConfig,
} from './4-set-up/8-finish.ts';


// ========================================================================= //
//                                  STEP 4                                   //
// ========================================================================= //

/**
 * Turn the unpacked Debian system into VivienneOS, inside a chroot. The
 * parts run in the order of the files in 4-set-up/. Returns the files
 * step 6 copies to the stick, apart from the system image (step 5).
 */
export async function setUpVivienneOS(c: Config, rootfs: string,
  workdir: string): Promise<{ chroot: Chroot, files: Omit<StickFiles,
    'squashfs'> }> {
  const ch = new Chroot(rootfs);
  const efiDir = path.join(workdir, 'efi');
  const packages = path.join(workdir, 'filesystem.packages');
  let kver = '';

  await inChroot(ch, true, async () => {
    // ** 1. Packages ** //
    await setUpApt(ch, c);
    await installPackages(ch, c);
    // ** 2. System: time, name, live-config, security, update tools ** //
    await setUpSystem(ch, c);
    await lockDown(ch);
    await installTools(ch, c);
    // ** 3. Accounts ** //
    await createAccounts(ch, c);
    // ** 4. Desktop: Flatpak, GNOME defaults, firewall ** //
    await installFlatpaks(ch, c);
    await setDconfDefaults(ch, c);
    await setUpFirewall(ch, c);
    // ** 5. Branding ** //
    await applyBranding(ch, c);
    // ** 6. Your own files and script ** //
    await applyCustom(ch, c);
    // ** 7. Kernel and boot image ** //
    kver = await prepareKernel(ch);
    // ** 8. Boot loader, records, clean up ** //
    saveBuildConfig(ch, c);
    await fetchBootLoader(ch, efiDir);
    fs.writeFileSync(packages, await packageList(ch));
    await cleanImage(ch);
  });

  return {
    chroot: ch,
    files: {
      vmlinuz: ch.path(`boot/vmlinuz-${kver}`),
      initrd: ch.path(`boot/initrd.img-${kver}`),
      packages, efiDir,
    },
  };
}
