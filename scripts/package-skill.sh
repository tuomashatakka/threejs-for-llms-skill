#!/bin/sh
# Packages the skill folder as an uploadable zip: scripts/package-skill.sh [out.zip]
# Excludes installs and build output so the zip holds only what the skill needs.
set -eu
cd "$(dirname "$0")/.."
out="${1:-dist/threejs-webgpu.zip}"
mkdir -p "$(dirname "$out")"
rm -f "$out"
zip -qr "$out" threejs-webgpu \
  -x 'threejs-webgpu/assets/project/node_modules/*' \
     'threejs-webgpu/assets/project/dist/*' \
     'threejs-webgpu/assets/project/llm/*'
echo "$out"
