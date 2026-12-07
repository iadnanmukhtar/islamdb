#!/bin/sh
# Install from the release checkout before enabling the nginx error-page location.
set -eu
repo=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
dest=${1:-/var/www/islamdb-public}
assets="$dest/_restart-assets"
install -d -m 755 "$dest/html" "$assets/css" "$assets/img" "$assets/fonts/inter" "$assets/fonts/literata"
for file in css/ux-foundations.css img/logo2.svg img/bookbinding-grain.webp \
    fonts/inter/InterVariable.woff2 fonts/inter/InterVariable-LICENSE.txt \
    fonts/literata/literata-latin-italic.woff2 fonts/literata/literata-latin-ext-italic.woff2 fonts/literata/OFL.txt
do
    install -m 644 "$repo/client/public/static/$file" "$assets/$file"
done
# A concurrent nginx reader sees a complete page throughout an update.
page=$(mktemp "$dest/html/.restart.XXXXXX")
trap 'rm -f "$page"' EXIT
install -m 644 "$repo/deploy/nginx/_app_restarting.html" "$page"
mv -f "$page" "$dest/html/_app_restarting.html"
