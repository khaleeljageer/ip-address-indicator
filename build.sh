#!/usr/bin/env bash
# Builds two packages from the same source into dist/:
#   - GNOME 45+   : ES modules, the files as they are in the repository
#   - GNOME 42-44 : the same code converted to the legacy `imports` format
set -euo pipefail
cd "$(dirname "$0")"

NAME=ip-address-indicator
FILES=(extension.js prefs.js metadata.json stylesheet.css LICENSE schemas/*.gschema.xml)

rm -rf dist
mkdir -p dist/modern dist/legacy
cp --parents "${FILES[@]}" dist/modern
cp --parents "${FILES[@]}" dist/legacy

# Convert ES module syntax to legacy imports.
sed -i -E \
    -e "s|^import (\w+) from 'gi://(\w+)';|const \1 = imports.gi.\2;|" \
    -e "s|^import \* as (\w+) from 'resource:///org/gnome/shell/ui/(\w+)\.js';|const \1 = imports.ui.\2;|" \
    -e "s|^import \{Extension\} from .*|const ExtensionUtils = imports.misc.extensionUtils;|" \
    -e "s|^import \{ExtensionPreferences, gettext as _\} from .*|const ExtensionUtils = imports.misc.extensionUtils;\nconst _ = imports.gettext.gettext;|" \
    -e "s/^export default class (\w+) extends (Extension|ExtensionPreferences) /class \1 /" \
    -e "s|this\.getSettings\(\)|ExtensionUtils.getSettings()|" \
    -e "s|this\.uuid|ExtensionUtils.getCurrentExtension().uuid|" \
    dist/legacy/extension.js dist/legacy/prefs.js

cat >> dist/legacy/extension.js <<'EOF'

function init() {
    return new IpAddrExtension();
}
EOF

cat >> dist/legacy/prefs.js <<'EOF'

function init() {
}

function fillPreferencesWindow(window) {
    new IpAddrPrefs().fillPreferencesWindow(window);
}
EOF

sed -i -E 's|"shell-version": \[.*\]|"shell-version": ["42", "43", "44"]|' \
    dist/legacy/metadata.json

if grep -nE '^(import|export) ' dist/legacy/*.js; then
    echo 'error: unconverted ES module syntax, update build.sh' >&2
    exit 1
fi

# GNOME 42-44 does not compile schemas for every install path; ship them.
glib-compile-schemas --strict dist/legacy/schemas

(cd dist/modern && zip -qr "../$NAME-45+.shell-extension.zip" .)
(cd dist/legacy && zip -qr "../$NAME-42-44.shell-extension.zip" .)
ls -1 dist/*.zip
