import type { Chroot } from '../../lib/chroot.ts';
import type { Config } from '../../config.ts';
import { info, warn } from '../../lib/run.ts';


// ========================================================================= //
//                                 PACKAGES                                  //
// ========================================================================= //

/**
 * Point apt at Debian's servers instead of the ISO's own package source.
 */
export async function setUpApt(ch: Chroot, c: Config): Promise<void> {
  const d = c.debian;
  const block = (uri: string, suites: string) => [
    'Types: deb',
    `URIs: ${uri}`,
    `Suites: ${suites}`,
    `Components: ${d.components.join(' ')}`,
    'Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg',
  ].join('\n');
  await ch.sh('rm -f /etc/apt/sources.list /etc/apt/sources.list.d/*');
  ch.write('etc/apt/sources.list.d/debian.sources',
    block(d.mirror, `${d.suite} ${d.suite}-updates`) + '\n\n' +
    block(d.security_mirror, `${d.suite}-security`) + '\n');
  await ch.apt('update');
}

export async function installPackages(ch: Chroot, c: Config)
  : Promise<void> {
  const p = c.packages;
  if (c.debian.upgrade) {
    info('Installing updates ...');
    await ch.apt('full-upgrade');
  }
  if (p.install.length > 0) {
    info(`Installing ${p.install.join(' ')}`);
    await ch.apt(`install ${p.install.join(' ')}`);
  }
  if (p.no_recommends.length > 0) {
    info(`Installing ${p.no_recommends.join(' ')} (without extras)`);
    await ch.apt(`install --no-install-recommends ${p.no_recommends
      .join(' ')}`);
  }
  // Only remove what's actually there; apt refuses unknown names.
  const installed = new Set((await ch.read(
    'dpkg-query -W -f \'${Package} ${db:Status-Status}\\n\'')).split('\n')
    .filter(l => l.endsWith(' installed')).map(l => l.split(' ')[0]));
  const remove = p.remove.filter(r => installed.has(r));
  if (remove.length > 0) {
    // apt also removes whatever depends on these; say so if it would.
    const purged = (await ch.read(`apt-get -s purge ${remove.join(' ')}`))
      .split('\n').filter(l => l.startsWith('Purg '))
      .map(l => l.split(' ')[1]);
    const extra = purged.filter(r => !remove.includes(r));
    if (extra.length > 0) {
      warn(`Removing ${remove.join(' ')} also removes ${extra.join(' ')}, ` +
        'which depend on them');
    }
    info(`Removing ${remove.join(' ')}`);
    await ch.apt(`purge ${remove.join(' ')}`);
  }
  await ch.apt('autoremove --purge');
}
