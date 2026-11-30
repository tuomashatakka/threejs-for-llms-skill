#!/bin/sh
# Packages the skill folder as an uploadable zip: scripts/package-skill.sh [out.zip]
# Excludes installs and build output so the zip holds only what the skill needs.
set -eu
cd "$(dirname "$0")/.."
out="${1:-dist/threejs-for-llms-skill.zip}"
mkdir -p "$(dirname "$out")"
rm -f "$out"
zip -qr "$out" threejs-for-llms-skill \
  -x 'threejs-for-llms-skill/assets/project/node_modules/*' \
     'threejs-for-llms-skill/assets/project/dist/*' \
     'threejs-for-llms-skill/assets/project/llm/*'
echo "$out"
