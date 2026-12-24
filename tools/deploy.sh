#!/bin/sh
# Builds the site and puts it on the VPS (dharoonbalajii.space). Old files in assets/ stay, so a page someone has open keeps working.
set -eu
cd "$(dirname "$0")/.."
npx vite build
find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.svg' -o -name '*.json' \) -exec gzip -9kfn {} +
COPYFILE_DISABLE=1 tar --no-xattrs -C dist -cf - . | ssh vps 'set -e; umask 022; d=/srv/portfolio; n=$(mktemp -d $d.XXXXXX); trap "rm -rf $n" EXIT
  tar -C $n -xf - --no-same-owner --no-same-permissions; mkdir -p $d/assets; cp -r $n/assets/. $d/assets/; rm -rf $n/assets; cp -r $n/. $d/; chmod -R u=rwX,go=rX $d'
echo "Live at https://dharoonbalajii.space/"
