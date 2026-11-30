#!/bin/sh
# Effect signatures, straight from the installed release. Run from the project root.
grep -n "^export const" node_modules/three/examples/jsm/tsl/display/*.js
