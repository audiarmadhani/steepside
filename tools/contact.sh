# sh tools/contact.sh out.jpg columns width picture...   Many pictures on one sheet.
o=$1; c=$2; w=$3; shift 3; magick montage "$@" -resize ${w}x -tile ${c}x -geometry +5+5 -background '#222' -quality 88 "$o"
