#!/bin/bash
# VivienneOS installer, without cloning the repository.
#
#   curl -fsSL https://raw.githubusercontent.com/seanpmaxwell/VivienneOS-Installer/main/install.sh | bash -s -- /dev/sdX
#
# Downloads the installer over HTTPS into a hidden temporary folder, runs it
# with the arguments given after "--" (as root, through sudo), then deletes
# the folder, also if the installer fails or is stopped with Ctrl+C.
#
# The installer runs from the folder you're in, so relative paths (--config,
# --iso, --image) work as usual, and its build folder is ./work here: keep
# it to skip downloading Debian's ISO next time.
#
# Piped into bash, this script arrives on bash's input, so the installer
# reads your answers from the terminal (/dev/tty) instead. Everything is in
# main(), which runs only once bash has read the whole script.
set -euo pipefail

REPO="${VIVIENNEOS_REPO:-seanpmaxwell/VivienneOS-Installer}"   # GitHub owner/name
BRANCH="${VIVIENNEOS_BRANCH:-main}"
TARBALL="https://github.com/$REPO/archive/refs/heads/$BRANCH.tar.gz"
NODE_MIN=24

fail() { echo "❌ $*" >&2; exit 1; }

main() {
    # ** Checks ** #
    [ "$(uname -m)" = x86_64 ] || fail "Needs a 64-bit x86 (amd64) PC; this is $(uname -m)."
    command -v curl > /dev/null || fail 'Needs curl.'
    command -v tar > /dev/null || fail 'Needs tar.'
    NODE=$(command -v node) || fail "Needs Node.js $NODE_MIN or newer: https://nodejs.org"
    NPM=$(command -v npm) || fail 'Needs npm (it comes with Node.js).'
    local major
    major=$("$NODE" -p 'process.versions.node.split(".")[0]' < /dev/null)
    [ "$major" -ge "$NODE_MIN" ] || fail "Needs Node.js $NODE_MIN or newer; this is $("$NODE" --version)."

    # Root only for building; --check-config, --print-config and --help
    # need neither root nor answers from you.
    local a building=1
    for a in "$@"; do
        case "$a" in --check-config|--print-config|-h|--help) building=0 ;; esac
    done
    SUDO=()
    [ "$building" -eq 0 ] || [ "$(id -u)" -eq 0 ] || SUDO=(sudo)

    # Where the installer reads your answers: the terminal, even when this
    # script itself came through a pipe.
    local input=/dev/stdin
    if [ ! -t 0 ]; then
        if { : < /dev/tty; } 2> /dev/null; then
            input=/dev/tty
        elif [ "$building" -eq 1 ]; then
            fail 'Needs a terminal, to ask you to confirm the stick.'
        else
            input=/dev/null
        fi
    fi

    # ** Temporary folder, removed however this ends ** #
    START_DIR=$PWD
    TMP=$(mktemp -d "${TMPDIR:-/tmp}/.vivienneos-installer-XXXXXX")
    trap cleanup EXIT
    trap 'exit 130' INT TERM

    # ** Download ** #
    echo "Downloading the VivienneOS installer ($REPO, $BRANCH) ..."
    curl -fsSL --proto '=https' --tlsv1.2 "$TARBALL" < /dev/null \
        | tar -xz -C "$TMP" --strip-components=1 \
        || fail "Couldn't download $TARBALL"
    [ -f "$TMP/src/run-install.ts" ] || fail "$TARBALL doesn't contain the installer."
    (cd "$TMP" && "$NPM" ci --omit=dev --no-audit --no-fund --silent < /dev/null) \
        || fail "Couldn't install the installer's dependencies (npm ci)."

    # ** Run, from the folder you started in ** #
    cd "$START_DIR"
    local status=0
    "${SUDO[@]}" "$NODE" "$TMP/src/run-install.ts" "$@" < "$input" || status=$?
    exit "$status"
}

cleanup() {
    cd "$START_DIR"
    rm -rf "$TMP"
}

main "$@"
