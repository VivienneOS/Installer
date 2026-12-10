import fs from 'node:fs';
import path from 'node:path';

import { GiB } from '../config.ts';
import { InstallError, tryRead } from '../lib/run.ts';


// ========================================================================= //
//                                   TOOLS                                   //
// ========================================================================= //

/**
 * Package names: Debian/Ubuntu, Fedora, Arch, openSUSE.
 */
interface Pkg { deb: string, fedora: string, arch: string, suse: string }

const SQUASHFS: Pkg = {
  deb: 'squashfs-tools', fedora: 'squashfs-tools', arch: 'squashfs-tools',
  suse: 'squashfs',
};
const UTIL_LINUX: Pkg = {
  deb: 'util-linux mount', fedora: 'util-linux', arch: 'util-linux',
  suse: 'util-linux',
};
const DOSFS: Pkg = {
  deb: 'dosfstools', fedora: 'dosfstools', arch: 'dosfstools',
  suse: 'dosfstools',
};
const GPGV: Pkg = {
  deb: 'gpgv', fedora: 'gnupg2', arch: 'gnupg', suse: 'gpg2',
};
const COREUTILS: Pkg = {
  deb: 'coreutils', fedora: 'coreutils', arch: 'coreutils',
  suse: 'coreutils',
};

// ext4 is formatted and checked with the new system's own tools (inside
// the chroot), so the host's e2fsprogs version doesn't matter.
const TOOLS: [string, Pkg][] = [
  ['unsquashfs', SQUASHFS],
  ['mksquashfs', SQUASHFS],
  ['sfdisk', UTIL_LINUX],
  ['mount', UTIL_LINUX],
  ['umount', UTIL_LINUX],
  ['losetup', UTIL_LINUX],
  ['lsblk', UTIL_LINUX],
  ['findmnt', UTIL_LINUX],
  ['blkid', UTIL_LINUX],
  ['wipefs', UTIL_LINUX],
  ['blockdev', UTIL_LINUX],
  ['mkfs.vfat', DOSFS],
  ['fsck.vfat', DOSFS],
  ['chroot', COREUTILS],
  ['sync', COREUTILS],
  ['gpgv', GPGV],
];

const PATH_DIRS = ['/usr/local/sbin', '/usr/local/bin', '/usr/sbin',
  '/usr/bin', '/sbin', '/bin'];

function hasTool(name: string): boolean {
  const dirs = [...(process.env.PATH ?? '').split(':'), ...PATH_DIRS];
  return dirs.some(d => {
    try {
      fs.accessSync(`${d}/${name}`, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}


// ========================================================================= //
//                                  CHECKS                                   //
// ========================================================================= //

export const WORKDIR_NEEDS = 25 * GiB;

/**
 * Everything about the host that could stop the build, checked before
 * any slow work. Nothing is ever installed on the host.
 */
export async function checkPc(workdir: string): Promise<void> {
  const problems: string[] = [];

  if (process.getuid?.() !== 0) {
    problems.push('Run it as root: sudo "$(command -v node)" ' +
      'src/run-install.ts ...');
  }
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    problems.push(`Needs a 64-bit x86 (amd64) Linux PC; this is ` +
      `${process.platform} on ${process.arch}. The new system's programs ` +
      `run during the build, and they're amd64 programs.`);
  }

  const missing = TOOLS.filter(([t]) => !hasTool(t));
  if (missing.length > 0) {
    const pkgs = (k: keyof Pkg) =>
      [...new Set(missing.map(([, p]) => p[k]))].join(' ');
    problems.push(
      `Missing tools: ${missing.map(([t]) => t).join(', ')}. Install:\n` +
      `      Debian, Ubuntu:  sudo apt install ${pkgs('deb')}\n` +
      `      Fedora:          sudo dnf install ${pkgs('fedora')}\n` +
      `      Arch:            sudo pacman -S ${pkgs('arch')}\n` +
      `      openSUSE:        sudo zypper install ${pkgs('suse')}`);
  }

  if (await inContainer()) {
    problems.push('This looks like a container. The installer needs the ' +
      'USB disk and loop devices; see "Containers" in the README.');
  }

  fs.mkdirSync(workdir, { recursive: true });
  const st = fs.statfsSync(workdir);
  const free = st.bavail * st.bsize;
  const held = await spaceHeld(workdir);
  if (free + held < WORKDIR_NEEDS) {
    problems.push(`${workdir} has ${(free / GiB).toFixed(1)} GB free` +
      (held > 0 ? ` (plus ${(held / GiB).toFixed(1)} GB from an earlier ` +
        'run)' : '') + `; the build needs about ${WORKDIR_NEEDS / GiB} ` +
      'GB. Use --workdir on a disk with more room.');
  }

  if (problems.length > 0) {
    throw new InstallError('Can\'t build on this PC yet:\n' +
      problems.map(p => '  - ' + p).join('\n'));
  }
}

/**
 * Space in the build folder that counts towards the build's needs: the
 * ISO (and a part-downloaded one), which the build would download anyway,
 * and an earlier run's files, which it deletes before making new ones.
 */
async function spaceHeld(workdir: string): Promise<number> {
  const names = fs.readdirSync(workdir).filter(n =>
    /\.iso(\.part)?$/.test(n) || ['rootfs', 'filesystem.squashfs',
      'filesystem.packages', 'efi'].includes(n));
  if (names.length === 0) {
    return 0;
  }
  // -x: only this disk, so anything mounted inside isn't counted.
  const out = await tryRead('du', ['-sxbc', '--',
    ...names.map(n => path.join(workdir, n))]);
  const total = /^(\d+)\s+total$/m.exec(out ?? '');
  return total ? Number(total[1]) : 0;
}

/**
 * True in a container (Docker, Podman, LXC ...) without loop devices.
 * A rootful --privileged container works, so that one isn't refused.
 */
async function inContainer(): Promise<boolean> {
  const virt = await tryRead('systemd-detect-virt', ['--container']);
  const container = (virt !== null && virt !== 'none') ||
    fs.existsSync('/.dockerenv') || fs.existsSync('/run/.containerenv');
  return container && !fs.existsSync('/dev/loop-control');
}
