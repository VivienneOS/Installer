import fs from 'node:fs';
import path from 'node:path';


// ========================================================================= //
//                                   TYPES                                   //
// ========================================================================= //

export type Persistence = 'read-write' | 'read-only';

export interface Account {
  name: string;
  full_name: string;
  password?: string;
  password_hash?: string;
  sudo: boolean;
  picture: string | null;
  force_password_change: boolean;
}

export interface BootEntry {
  id: string;
  title: string;
  persistence: Persistence;
  toram?: boolean;
  options?: string[];
  advanced?: boolean;
}

export interface FirewallRule {
  proto: 'tcp' | 'udp' | 'any';
  to: string;
  port: number;
  comment?: string;
}

export interface Config {
  debian: {
    iso_folder: string;
    iso_name: string;
    mirror: string;
    security_mirror: string;
    suite: string;
    components: string[];
    upgrade: boolean;
  };
  system: {
    hostname: string | null;
    timezone: string;
    hardware_clock: 'local' | 'utc';
    locale: string | null;
    keyboard: { layout: string | null, variant: string | null };
  };
  packages: { install: string[], no_recommends: string[], remove: string[] };
  flatpak: {
    remotes: { name: string, url: string }[];
    apps: string[];
  };
  accounts: Account[];
  boot_menu: {
    timeout: number;
    default: string;
    gfxmode: string[];
    common_options: string[];
    private_options: string[];
    entries: BootEntry[];
    firmware_settings: boolean;
  };
  nvidia_off_service: boolean;
  fast_install: boolean;
  firewall: {
    enabled: boolean;
    incoming: 'allow' | 'deny' | 'reject';
    outgoing: 'allow' | 'deny' | 'reject';
    allow_in: FirewallRule[];
  };
  desktop: {
    dconf_defaults: string[];
    wallpaper: string | null;
    login_logo: string | null;
    terminal: 'ptyxis' | null;
    files_addon: boolean;
  };
  overlay_dir: string | null;
  post_install_script: string | null;
  partitions: {
    efi_size: string;
    live_size: string;
    persistence_size: string | null;
    image_size: string;
  };
}

/**
 * From the command line.
 */
export interface BuildOptions {
  device?: string;
  image?: string;
  iso?: string;
  workdir: string;
  allowAnyDisk: boolean;
}

type Obj = Record<string, unknown>;


// ========================================================================= //
//                                 CONSTANTS                                 //
// ========================================================================= //

export const INSTALLER_DIR = path.resolve(import.meta.dirname, '..');
export const DEFAULTS_FILE = path.join(INSTALLER_DIR, 'vivienneos.json');

// Options the installer sets itself on every boot menu entry.
const RESERVED_OPTIONS = new RegExp('^(boot|components|persistence|' +
  'persistence-read-only|toram|live-media-path)(=|$)');

const RESERVED_NAMES = new Set([
  'root', 'daemon', 'bin', 'sys', 'sync', 'games', 'man', 'lp', 'mail',
  'news', 'uucp', 'proxy', 'www-data', 'backup', 'list', 'irc', 'nobody',
  'systemd-network', 'systemd-timesync', 'messagebus', 'avahi', 'polkitd',
  'sudo', 'live', 'gdm',
]);

const ACCOUNT_KEYS = [
  'name', 'full_name', 'password', 'password_hash', 'sudo', 'picture',
  'force_password_change',
];
const ENTRY_KEYS = [
  'id', 'title', 'persistence', 'toram', 'options', 'advanced',
];
const RULE_KEYS = ['proto', 'to', 'port', 'comment'];
const REMOTE_KEYS = ['name', 'url'];

const MAX_PICTURE_BYTES = 1024 * 1024;


// ========================================================================= //
//                                  LOADING                                  //
// ========================================================================= //

/**
 * Read the defaults, then merge the user's file over them. Paths in each
 * file are made absolute relative to that file. Throws ConfigError with
 * every problem found, so the user can fix them all at once.
 */
export function loadConfig(userFile?: string): Config {
  const errs: string[] = [];
  const merged = readJson(DEFAULTS_FILE, errs);
  if (userFile !== undefined) {
    const user = readJson(userFile, errs);
    mergeInto(merged, user, '', errs);
  }
  // Unreadable files leave nothing useful to check. Unknown keys don't
  // stop the checks, so every problem is listed in one go.
  if (!errs.some(e => /: (can't read|not valid JSON|must be)/.test(e))) {
    validate(merged, errs);
  }
  if (errs.length > 0) {
    throw new ConfigError(errs);
  }
  return merged as unknown as Config;
}

export class ConfigError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super('Problems in the settings:\n' + problems.map(p => '  - ' + p)
      .join('\n'));
    this.problems = problems;
  }
}

function readJson(file: string, errs: string[]): Obj {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    errs.push(`${file}: can't read it (${(e as Error).message})`);
    return {};
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    errs.push(`${file}: not valid JSON (${(e as Error).message})`);
    return {};
  }
  if (!isObj(data)) {
    errs.push(`${file}: must be a JSON object ({ ... })`);
    return {};
  }
  stripComments(data);
  resolvePaths(data, path.dirname(path.resolve(file)));
  return data;
}

/**
 * Remove "_..." keys everywhere.
 */
function stripComments(v: unknown): void {
  if (Array.isArray(v)) {
    v.forEach(stripComments);
  } else if (isObj(v)) {
    for (const k of Object.keys(v)) {
      if (k.startsWith('_')) {
        delete v[k];
      } else {
        stripComments(v[k]);
      }
    }
  }
}

/**
 * Make the known path settings absolute, relative to their file.
 */
function resolvePaths(data: Obj, dir: string): void {
  const abs = (p: unknown) =>
    (typeof p === 'string' ? path.resolve(dir, p) : p);
  const desktop = data.desktop;
  if (isObj(desktop)) {
    if (Array.isArray(desktop.dconf_defaults)) {
      desktop.dconf_defaults = desktop.dconf_defaults.map(abs);
    }
    for (const k of ['wallpaper', 'login_logo']) {
      if (k in desktop) {
        desktop[k] = abs(desktop[k]);
      }
    }
  }
  for (const k of ['overlay_dir', 'post_install_script']) {
    if (k in data) {
      data[k] = abs(data[k]);
    }
  }
  if (Array.isArray(data.accounts)) {
    for (const a of data.accounts) {
      if (isObj(a) && 'picture' in a) {
        a.picture = abs(a.picture);
      }
    }
  }
}

/**
 * Objects merge key by key; lists and plain values replace.
 */
function mergeInto(base: Obj, over: Obj, at: string, errs: string[]): void {
  for (const [k, v] of Object.entries(over)) {
    const key = at + k;
    if (!(k in base)) {
      errs.push(`${key}: unknown setting`);
    } else if (isObj(base[k]) && isObj(v)) {
      mergeInto(base[k], v, key + '.', errs);
    } else {
      base[k] = v;
    }
  }
}


// ========================================================================= //
//                                VALIDATION                                 //
// ========================================================================= //

function validate(c: Obj, errs: string[]): void {
  const v = new Validator(errs);

  // ** debian ** //
  const d = v.obj(c, 'debian');
  v.url(d, 'debian.iso_folder', 'https:');
  v.str(d, 'debian.iso_name', /^[\w.-]*\*[\w.-]*\.iso$/,
    'a file name with one * for the version, ending in .iso');
  v.url(d, 'debian.mirror');
  v.url(d, 'debian.security_mirror');
  v.str(d, 'debian.suite', /^[a-z]+$/, 'a Debian release name');
  v.list(d, 'debian.components', /^[a-z-]+$/, 'component names');
  v.bool(d, 'debian.upgrade');

  // ** system ** //
  const s = v.obj(c, 'system');
  v.str(s, 'system.hostname', /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/,
    'lowercase letters, digits and -', true);
  v.str(s, 'system.timezone', /^[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+)*$/,
    'a time zone name such as America/Los_Angeles');
  v.oneOf(s, 'system.hardware_clock', ['local', 'utc']);
  v.str(s, 'system.locale', /^[a-z]{2,3}_[A-Z]{2}\.UTF-8$/,
    'a locale such as en_US.UTF-8', true);
  const kb = v.obj(s, 'system.keyboard');
  v.str(kb, 'system.keyboard.layout', /^[a-z0-9_,-]+$/, 'e.g. "us" or "us,de"',
    true);
  v.str(kb, 'system.keyboard.variant', /^[a-z0-9_,-]*$/,
    'e.g. "nodeadkeys"', true);

  // ** packages ** //
  const p = v.obj(c, 'packages');
  const pkg = /^[a-z0-9][a-z0-9+.-]+$/;
  const install = v.list(p, 'packages.install', pkg, 'Debian package names');
  install.push(...v.list(p, 'packages.no_recommends', pkg,
    'Debian package names'));
  const remove = v.list(p, 'packages.remove', pkg, 'Debian package names');
  for (const name of install.filter(x => remove.includes(x))) {
    errs.push(`packages: "${name}" is in both install and remove`);
  }

  // ** flatpak ** //
  const f = v.obj(c, 'flatpak');
  const remotes = v.items(f, 'flatpak.remotes', REMOTE_KEYS);
  remotes.forEach((r, i) => {
    v.str(r, `flatpak.remotes[${i}].name`, /^[a-z0-9-]+$/, 'e.g. "flathub"');
    v.url(r, `flatpak.remotes[${i}].url`, 'https:');
  });
  v.list(f, 'flatpak.apps', /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+){2,}$/,
    'app IDs such as org.videolan.VLC');
  if (remotes.length === 0 && Array.isArray(f.apps) && f.apps.length > 0) {
    errs.push('flatpak.apps: needs at least one entry in flatpak.remotes');
  }

  // ** accounts ** //
  validateAccounts(c, v, errs);

  // ** boot menu ** //
  validateBootMenu(c, v, errs);
  v.bool(c, 'nvidia_off_service');
  v.bool(c, 'fast_install');

  // ** firewall ** //
  const fw = v.obj(c, 'firewall');
  v.bool(fw, 'firewall.enabled');
  v.oneOf(fw, 'firewall.incoming', ['allow', 'deny', 'reject']);
  v.oneOf(fw, 'firewall.outgoing', ['allow', 'deny', 'reject']);
  v.items(fw, 'firewall.allow_in', RULE_KEYS).forEach((r, i) => {
    const at = `firewall.allow_in[${i}]`;
    v.oneOf(r, at + '.proto', ['tcp', 'udp', 'any']);
    v.str(r, at + '.to', /^(any|[0-9a-fA-F.:/]+)$/, 'an IP address or "any"');
    v.int(r, at + '.port', 1, 65535);
    if ('comment' in r) {
      v.str(r, at + '.comment', /^[^'"\\\n]*$/, 'text without quotes');
    }
  });

  // ** desktop ** //
  const dt = v.obj(c, 'desktop');
  for (const [i, file] of v.list(dt, 'desktop.dconf_defaults', /^\//,
    'file paths').entries()) {
    v.file(file, `desktop.dconf_defaults[${i}]`);
  }
  for (const k of ['wallpaper', 'login_logo']) {
    if (dt[k] !== null) {
      const file = v.str(dt, 'desktop.' + k, /\.png$/i, 'a .png file', true);
      if (file) {
        v.file(file, 'desktop.' + k);
      }
    }
  }
  v.oneOf(dt, 'desktop.terminal', ['ptyxis', null]);
  v.bool(dt, 'desktop.files_addon');
  if (dt.files_addon === true && dt.terminal !== 'ptyxis') {
    errs.push('desktop.files_addon: opens Ptyxis, so it needs ' +
      'desktop.terminal "ptyxis"');
  }

  // ** your own files and script ** //
  if (c.overlay_dir !== null) {
    const dir = v.str(c, 'overlay_dir', /^\//, 'a folder', true);
    if (dir && !(fs.existsSync(dir) && fs.statSync(dir).isDirectory())) {
      errs.push(`overlay_dir: folder not found: ${dir}`);
    }
  }
  if (c.post_install_script !== null) {
    const f = v.str(c, 'post_install_script', /^\//, 'a file', true);
    if (f) {
      v.file(f, 'post_install_script');
    }
  }

  // ** partitions ** //
  validatePartitions(c, v, errs);
}

function validateAccounts(c: Obj, v: Validator, errs: string[]): void {
  const accounts = v.items(c, 'accounts', ACCOUNT_KEYS);
  if (accounts.length === 0) {
    errs.push('accounts: list at least one account');
    return;
  }
  const seen = new Set<string>();
  accounts.forEach((a, i) => {
    const at = `accounts[${i}]`;
    const name = v.str(a, at + '.name', /^[a-z_][a-z0-9_-]{0,31}$/,
      'lowercase letters, digits, - and _ (up to 32)');
    if (name) {
      if (RESERVED_NAMES.has(name)) {
        errs.push(`${at}.name: "${name}" is a system name`);
      }
      if (seen.has(name)) {
        errs.push(`${at}.name: "${name}" is listed twice`);
      }
      seen.add(name);
    }
    if (!('full_name' in a)) {
      a.full_name = name ?? '';
    }
    v.str(a, at + '.full_name', /^[^:,=\n]*$/, 'text without : , or =');
    const hasPw = 'password' in a, hasHash = 'password_hash' in a;
    if (hasPw === hasHash) {
      errs.push(`${at}: give either password or password_hash`);
    } else if (hasPw) {
      v.str(a, at + '.password', /^[^\n:]+$/, 'not empty, no : ');
    } else {
      v.str(a, at + '.password_hash', /^\$(y|gy|6|5)\$[^:\n]+$/,
        'a hash from "openssl passwd -6" or "mkpasswd"');
    }
    a.sudo ??= false;
    a.force_password_change ??= false;
    a.picture ??= null;
    v.bool(a, at + '.sudo');
    v.bool(a, at + '.force_password_change');
    if (a.picture !== null) {
      const pic = v.str(a, at + '.picture', /\.png$/i, 'a .png file');
      if (pic && v.file(pic, at + '.picture') &&
          fs.statSync(pic).size >= MAX_PICTURE_BYTES) {
        errs.push(`${at}.picture: must be under 1 MB, or GNOME refuses it`);
      }
    }
  });
  if (!accounts.some(a => a.sudo === true)) {
    errs.push('accounts: at least one account needs "sudo": true');
  }
}

function validateBootMenu(c: Obj, v: Validator, errs: string[]): void {
  const b = v.obj(c, 'boot_menu');
  const opt = /^[^\s"'\\$;{}]+$/;
  const optWhat = 'boot options without spaces, quotes, \\, $, ; or braces';
  v.int(b, 'boot_menu.timeout', 0, 300);
  v.list(b, 'boot_menu.gfxmode', /^(\d+x\d+(x\d+)?|auto)$/,
    'sizes such as "1024x768", or "auto"');
  for (const k of ['common_options', 'private_options']) {
    for (const o of v.list(b, 'boot_menu.' + k, opt, optWhat)) {
      if (RESERVED_OPTIONS.test(o)) {
        errs.push(`boot_menu.${k}: "${o}" is set by the installer`);
      }
    }
  }
  v.bool(b, 'boot_menu.firmware_settings');

  const entries = v.items(b, 'boot_menu.entries', ENTRY_KEYS);
  const ids = new Set<string>();
  entries.forEach((e, i) => {
    const at = `boot_menu.entries[${i}]`;
    const id = v.str(e, at + '.id', /^[a-z0-9-]+$/,
      'lowercase letters, digits and -');
    if (id) {
      if (ids.has(id)) {
        errs.push(`${at}.id: "${id}" is used twice`);
      }
      ids.add(id);
    }
    v.str(e, at + '.title', /^[^"\\$\n]+$/, 'text without ", \\ or $');
    v.oneOf(e, at + '.persistence', ['read-write', 'read-only']);
    e.toram ??= false;
    e.advanced ??= false;
    e.options ??= [];
    v.bool(e, at + '.toram');
    v.bool(e, at + '.advanced');
    for (const o of v.list(e, at + '.options', opt, optWhat)) {
      if (RESERVED_OPTIONS.test(o)) {
        errs.push(`${at}.options: "${o}" is set by the installer`);
      }
    }
  });
  if (entries.length === 0) {
    errs.push('boot_menu.entries: list at least one entry');
  } else if (!entries.some(e => e.persistence === 'read-write' && !e.toram)) {
    errs.push('boot_menu.entries: needs one "read-write" entry without ' +
      '"toram", where routine-update and kernel-update can run');
  }
  const def = v.str(b, 'boot_menu.default', /./, 'an entry id');
  if (def && !ids.has(def)) {
    errs.push(`boot_menu.default: no entry has the id "${def}"`);
  }
}

function validatePartitions(c: Obj, v: Validator, errs: string[]): void {
  const p = v.obj(c, 'partitions');
  const efi = v.size(p, 'partitions.efi_size', 256 * MiB);
  const live = v.size(p, 'partitions.live_size', 8 * GiB);
  const image = v.size(p, 'partitions.image_size', 16 * GiB);
  const persist = p.persistence_size === null ? 1 * GiB
    : v.size(p, 'partitions.persistence_size', 1 * GiB);
  if (efi && live && image && persist &&
      efi + live + persist + 2 * MiB > image) {
    errs.push('partitions.image_size: too small for the EFI, LIVE and ' +
      'persistence partitions (persistence needs at least 1G)');
  }
}


// ========================================================================= //
//                                 VALIDATOR                                 //
// ========================================================================= //

export const MiB = 1024 * 1024;
export const GiB = 1024 * MiB;

/**
 * "512M" or "16G" in bytes, or null.
 */
export function parseSize(s: string): number | null {
  const m = /^(\d+)([MG])$/.exec(s);
  return m ? Number(m[1]) * (m[2] === 'G' ? GiB : MiB) : null;
}

/**
 * Small checks that record a readable message and carry on, so every
 * problem is reported in one go. Each returns the value if it's valid.
 */
class Validator {
  private readonly errs: string[];

  constructor(errs: string[]) {
    this.errs = errs;
  }

  private bad(at: string, what: string, got: unknown): void {
    this.errs.push(`${at}: should be ${what}, not ${JSON.stringify(got)}`);
  }

  private last(at: string): string {
    return at.slice(at.lastIndexOf('.') + 1);
  }

  obj(o: Obj, at: string): Obj {
    const val = o[this.last(at)];
    if (isObj(val)) {
      return val;
    }
    this.bad(at, 'an object { ... }', val);
    return {};
  }

  str(o: Obj, at: string, re: RegExp, what: string, nullable = false)
    : string | null {
    const val = o[this.last(at)];
    if (val === null && nullable) {
      return null;
    }
    if (typeof val === 'string' && re.test(val)) {
      return val;
    }
    this.bad(at, what + (nullable ? ' (or null)' : ''), val);
    return null;
  }

  bool(o: Obj, at: string): boolean | null {
    const val = o[this.last(at)];
    if (typeof val === 'boolean') {
      return val;
    }
    this.bad(at, 'true or false', val);
    return null;
  }

  int(o: Obj, at: string, min: number, max: number): number | null {
    const val = o[this.last(at)];
    if (Number.isInteger(val) && (val as number) >= min &&
        (val as number) <= max) {
      return val as number;
    }
    this.bad(at, `a whole number from ${min} to ${max}`, val);
    return null;
  }

  oneOf(o: Obj, at: string, allowed: (string | null)[]): void {
    const val = o[this.last(at)];
    if (!allowed.includes(val as string | null)) {
      this.bad(at, 'one of ' + allowed.map(a => JSON.stringify(a))
        .join(', '), val);
    }
  }

  url(o: Obj, at: string, protocol?: string): void {
    const val = o[this.last(at)];
    let ok = false;
    try {
      const u = new URL(val as string);
      ok = protocol ? u.protocol === protocol
        : ['http:', 'https:'].includes(u.protocol);
    } catch {
      ok = false;
    }
    if (!ok) {
      this.bad(at, `a${protocol === 'https:' ? 'n https' : ''} web address`,
        val);
    }
  }

  list(o: Obj, at: string, re: RegExp, what: string): string[] {
    const val = o[this.last(at)];
    if (!Array.isArray(val)) {
      this.bad(at, `a list of ${what}`, val);
      return [];
    }
    const good: string[] = [];
    val.forEach((x, i) => {
      if (typeof x === 'string' && re.test(x)) {
        good.push(x);
      } else {
        this.bad(`${at}[${i}]`, what.replace(/s$/, ''), x);
      }
    });
    return good;
  }

  /**
   * A list of objects that may only use the given keys.
   */
  items(o: Obj, at: string, keys: string[]): Obj[] {
    const val = o[this.last(at)];
    if (!Array.isArray(val)) {
      this.bad(at, 'a list [ ... ]', val);
      return [];
    }
    const good: Obj[] = [];
    val.forEach((x, i) => {
      if (!isObj(x)) {
        this.bad(`${at}[${i}]`, 'an object { ... }', x);
        return;
      }
      for (const k of Object.keys(x).filter(k => !keys.includes(k))) {
        this.errs.push(`${at}[${i}].${k}: unknown setting`);
      }
      good.push(x);
    });
    return good;
  }

  size(o: Obj, at: string, min: number): number | null {
    const val = o[this.last(at)];
    const n = typeof val === 'string' ? parseSize(val) : null;
    if (n === null) {
      this.bad(at, 'a size such as "512M" or "16G"', val);
      return null;
    }
    if (n < min) {
      this.errs.push(`${at}: at least ${min / MiB >= 1024 ? min / GiB + 'G'
        : min / MiB + 'M'}`);
      return null;
    }
    return n;
  }

  file(file: string, at: string): boolean {
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      return true;
    }
    this.errs.push(`${at}: file not found: ${file}`);
    return false;
  }
}

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
