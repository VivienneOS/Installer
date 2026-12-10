import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

import type { Chroot } from '../lib/chroot.ts';
import { inChroot, mount, removeTree } from '../lib/chroot.ts';
import { MiB, parseSize } from '../config.ts';
import type { Config } from '../config.ts';
import { renderGrubCfg } from '../lib/grub-menu.ts';
import {
  InstallError, info, onCleanup, read, run, tryRead,
} from '../lib/run.ts';
import {
  describe, recheckTarget, unmountDisk,
} from './2-check-target.ts';
import type { Disk } from './2-check-target.ts';


// ========================================================================= //
//                                  STEP 6                                   //
// ========================================================================= //

/**
 * Write everything to the confirmed stick, or to a new image file. If it
 * fails, the message says whether anything had been erased yet.
 */
export async function writeStick(c: Config, target: Disk | string,
  ch: Chroot, files: StickFiles, workdir: string): Promise<void> {
  let dev: string;
  if (typeof target === 'string') {
    dev = await attachImage(target, c.partitions.image_size);
  } else {
    await recheckTarget(target);
    dev = target.path;
  }
  const progress = { erased: false };
  try {
    await fillStick(dev, c, ch, files, workdir, progress);
  } catch (e) {
    const what = typeof target === 'string' ? target
      : `The stick (${describe(target)})`;
    if (e instanceof Error) {
      e.message += progress.erased
        ? `\n\n${what} was partly written and won't boot. Fix the ` +
          'problem and run the installer again.'
        : `\n\nNothing was written to ${what}.`;
    }
    throw e;
  }
  await removeBuildFiles(workdir);
}

/**
 * After a good build: everything in the build folder except the ISO,
 * which is kept so the next build doesn't download it again.
 */
async function removeBuildFiles(workdir: string): Promise<void> {
  for (const f of ['rootfs', 'filesystem.squashfs', 'filesystem.packages',
    'efi', 'mnt', 'iso', 'grub.cfg', 'persistence.conf']) {
    await removeTree(path.join(workdir, f));
  }
}


// ========================================================================= //
//                                   TYPES                                   //
// ========================================================================= //

/**
 * What goes on the stick, all prepared in the work folder.
 */
export interface StickFiles {
  vmlinuz: string;
  initrd: string;
  squashfs: string;
  packages: string;
  efiDir: string;
}

interface Parts { efi: string, live: string, persistence: string }


// ========================================================================= //
//                               TARGET DEVICE                               //
// ========================================================================= //

/**
 * An image file of image_size, attached as a loop device with partitions.
 */
async function attachImage(file: string, size: string)
  : Promise<string> {
  const fd = fs.openSync(file, 'wx');
  fs.ftruncateSync(fd, parseSize(size)!);
  fs.closeSync(fd);
  const dev = await read('losetup', ['--find', '--show', '--partscan', file]);
  onCleanup(`detach ${dev}`, () => run('losetup', ['-d', dev]));
  return dev;
}

/**
 * Erase the disk and make the EFI, LIVE and persistence partitions.
 * The EFI partition is named and labelled VivienneOS, for firmware boot
 * menus that show a name. Many (Dell's included) show their own
 * "UEFI: <stick model>, Partition 1" instead, whatever the name.
 * persistence must keep its name: live-boot looks for it.
 */
async function partition(dev: string, c: Config,
  progress: { erased: boolean }): Promise<Parts> {
  const p = c.partitions;
  const mib = (s: string) => `${parseSize(s)! / MiB}MiB`;
  await unmountDisk(dev);
  progress.erased = true;
  await run('wipefs', ['-a', dev]);
  const script = 'label: gpt\n' +
    `size=${mib(p.efi_size)}, type=U, name=VivienneOS\n` +
    `size=${mib(p.live_size)}, type=L, name=LIVE\n` +
    (p.persistence_size === null ? 'type=L, name=persistence\n'
      : `size=${mib(p.persistence_size)}, type=L, name=persistence\n`);
  await run('sfdisk', ['--quiet', dev], { input: script, stdio: undefined });
  await tryRead('udevadm', ['settle']);

  // Wait for the three partition devices to appear.
  for (let i = 0; i < 20; i++) {
    const out = await read('lsblk', ['-rn', '-p', '-o', 'PATH,TYPE', dev]);
    const parts = out.split('\n').map(l => l.split(' '))
      .filter(([, t]) => t === 'part').map(([p]) => p!);
    if (parts.length === 3 && parts.every(p => fs.existsSync(p))) {
      await unmountDisk(dev);
      return { efi: parts[0]!, live: parts[1]!, persistence: parts[2]! };
    }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new InstallError(`The new partitions on ${dev} didn't appear. ` +
    'Unplug the stick, plug it back in and run the installer again.');
}


// ========================================================================= //
//                                  WRITING                                  //
// ========================================================================= //

/**
 * Partition, format and fill the stick (or image). ext4 is made and
 * checked with the new system's own tools, through the chroot.
 */
async function fillStick(dev: string, c: Config, ch: Chroot,
  files: StickFiles, workdir: string, progress: { erased: boolean })
  : Promise<void> {
  info(`Partitioning ${dev}`);
  const parts = await partition(dev, c, progress);

  info('Formatting');
  await run('mkfs.vfat', ['-F', '32', '-n', 'VivienneOS', parts.efi]);
  await inChroot(ch, false, () => ch.sh(`mkfs.ext4 -q -F -L LIVE ` +
    `${parts.live} && mkfs.ext4 -q -F -L persistence ${parts.persistence}`));
  // The desktop may open the newly formatted partitions by itself.
  await tryRead('udevadm', ['settle']);
  await unmountDisk(dev);
  const liveUuid = await read('blkid', ['-s', 'UUID', '-o', 'value',
    parts.live]);

  // ** Copy ** //
  const mnt = path.join(workdir, 'mnt');
  const dirs = { efi: path.join(mnt, 'efi'), live: path.join(mnt, 'live'),
    persistence: path.join(mnt, 'persistence') };
  const plan: [string, string][] = [
    [files.vmlinuz, 'live/live/vmlinuz'],
    [files.initrd, 'live/live/initrd.img'],
    // The backup boot image that routine-update and kernel-update restore.
    [files.initrd, 'live/live/initrd.img.good'],
    [files.packages, 'live/live/filesystem.packages'],
    [files.squashfs, 'live/live/filesystem.squashfs'],
    [path.join(files.efiDir, 'BOOTX64.EFI'), 'efi/EFI/BOOT/BOOTX64.EFI'],
    [path.join(files.efiDir, 'grubx64.efi'), 'efi/EFI/BOOT/grubx64.efi'],
  ];
  const grubCfg = path.join(workdir, 'grub.cfg');
  fs.writeFileSync(grubCfg, renderGrubCfg(c, liveUuid));
  plan.push([grubCfg, 'efi/EFI/debian/grub.cfg'],
    [grubCfg, 'efi/EFI/BOOT/grub.cfg']);
  // "/ union": changes anywhere in the system are saved.
  const persistConf = path.join(workdir, 'persistence.conf');
  fs.writeFileSync(persistConf, '/ union\n');
  plan.push([persistConf, 'persistence/persistence.conf']);

  let mounted = await mountParts(parts, dirs, []);
  try {
    info('Copying the system to the stick (several minutes on a slow ' +
      'stick) ...');
    for (const [from, to] of plan) {
      const dest = path.join(mnt, to);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      await fs.promises.copyFile(from, dest);
      fs.chmodSync(dest, 0o644);
    }
    // Saved changes go in rw/ (work/ is overlayfs's scratch folder).
    // Made now, so even the first boot can be a Private session.
    for (const d of ['rw', 'work']) {
      fs.mkdirSync(path.join(dirs.persistence, d), { mode: 0o755 });
    }
    info('Writing everything out to the stick ...');
    await run('sync', []);
  } finally {
    for (const u of mounted.reverse()) {
      await u();
    }
  }

  // ** Read back and check ** //
  info('Reading every file back ...');
  mounted = await mountParts(parts, dirs, ['-o', 'ro']);
  try {
    for (const [from, to] of plan) {
      if (await hash(from) !== await hash(path.join(mnt, to))) {
        throw new InstallError(`${to.split('/').slice(1).join('/')} ` +
          'reads back differently from what was written: the stick may ' +
          'be faulty.');
      }
    }
  } finally {
    for (const u of mounted.reverse()) {
      await u();
    }
  }
  info('Checking the filesystems ...');
  await unmountDisk(dev);
  await run('fsck.vfat', ['-n', parts.efi]);
  await inChroot(ch, false, () => ch.sh(`e2fsck -fn ${parts.live} && ` +
    `e2fsck -fn ${parts.persistence}`));
}

async function mountParts(parts: Parts, dirs: Parts, opts: string[])
  : Promise<(() => Promise<void>)[]> {
  return [
    await mount([...opts, parts.efi], dirs.efi, false),
    await mount([...opts, parts.live], dirs.live, false),
    await mount([...opts, parts.persistence], dirs.persistence, false),
  ];
}

async function hash(file: string): Promise<string> {
  const h = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), h);
  return h.digest('hex');
}
