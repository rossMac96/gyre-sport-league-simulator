#!/bin/sh
# Rebake public/athlete.bin. $1 is a folder holding the unpacked CC0 sources: hbm/, ual1/, ual2/ (see README).
set -e; cd "$(dirname "$0")/.."; blender -b --python-exit-code 1 --python tools/bake_athlete.py -- "$1/hbm/human_base_meshes_bundle.blend" "$1/ual1/UAL1_Standard.glb" "$1/ual2/UAL2_Standard.glb" public/athlete.bin
