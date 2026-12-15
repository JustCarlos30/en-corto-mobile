#!/usr/bin/env bash
# Arma los íconos de la app desde las fuentes SVG de assets/brand y assets/icons.
# Requiere rsvg-convert (librsvg) e ImageMagick 7 (`magick`). Los PNG generados
# se versionan: no hace falta correr esto para compilar, solo al cambiar un SVG.
set -euo pipefail
cd "$(dirname "$0")/.."
BG="#0e0f0c"
MARK=assets/brand/mark.svg
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# La marca a un tamaño dado, centrada (con el ajuste óptico de la composición).
mark() { # tamaño lienzo, ancho de la marca, salida
  rsvg-convert -w "$2" -h "$2" "$MARK" -o "$TMP/m.png"
  magick -size "$1x$1" xc:none "$TMP/m.png" -gravity center \
    -geometry "+$(( -17 * $2 / 1024 ))+$(( -33 * $2 / 1024 ))" -composite "$3"
}

# iOS / genérico: marca sobre fondo oscuro, sin transparencia.
mark 1024 900 "$TMP/icon.png"
magick -size 1024x1024 "xc:$BG" "$TMP/icon.png" -composite -alpha off assets/icon.png

# Android adaptativo: el sistema recorta en círculo o squircle (zona segura 66 %).
mark 1024 700 assets/android-icon-foreground.png
magick -size 1024x1024 "xc:$BG" -alpha off assets/android-icon-background.png

# Monocromo (Android 13 temático) y notificación: silueta blanca, con la cara,
# los puntos y el contorno calados.
monochrome() { # entrada, salida
  magick "$1" -fuzz 18% -fill none -opaque "$BG" -opaque "#11140a" \
    -channel RGB -evaluate set 100% +channel "$2"
}
monochrome assets/android-icon-foreground.png assets/android-icon-monochrome.png
mark 96 84 "$TMP/n.png"
monochrome "$TMP/n.png" assets/notification-icon.png

# Splash: la marca sola; el fondo lo pone app.json.
mark 1024 1024 assets/splash-icon.png

# Favicon (web).
magick assets/icon.png -resize 48x48 assets/favicon.png

# Íconos de la interfaz: blancos sobre transparente; la app los tiñe.
for f in assets/icons/*.svg; do
  n=$(basename "$f" .svg)
  rsvg-convert -w 72 -h 72 "$f" -o "assets/icons/$n.png"
done
echo "Listo: íconos regenerados."
