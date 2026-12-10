#!/usr/bin/env bash
set -euo pipefail

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR="${1:-$HOME/.gemini/config/plugins/agy-pet}"

if [ "$SOURCE_DIR" != "$TARGET_DIR" ]; then
  echo "Installing Agy Pet to $TARGET_DIR ..."
  mkdir -p "$TARGET_DIR"
  if command -v rsync >/dev/null 2>&1; then
    rsync -a --delete --exclude='.git' --exclude='dist' --exclude='node_modules' --exclude='*.log' --exclude='*.tmp' "$SOURCE_DIR/" "$TARGET_DIR/"
  else
    rm -rf "$TARGET_DIR"/*
    tar -C "$SOURCE_DIR" --exclude='.git' --exclude='dist' --exclude='node_modules' --exclude='*.log' --exclude='*.tmp' -cf - . | tar -C "$TARGET_DIR" -xf -
  fi
fi

if [ ! -d "$TARGET_DIR/node_modules/electron" ]; then
  echo "Installing Electron dependency via npm ..."
  (cd "$TARGET_DIR" && npm install --no-audit --no-fund)
fi

rm -f "$HOME/.agy-pet/paused.flag"
echo "Agy Pet installed successfully. Restart Antigravity or toggle the plugin under Customizations -> Plugins."
