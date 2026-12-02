#!/usr/bin/env bash
# Download the Real-ESRGAN compact model weights (about 12 MB) into ./weights.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p weights
base=https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0
for f in realesr-general-x4v3.pth realesr-general-wdn-x4v3.pth realesr-animevideov3.pth; do
  [ -s "weights/$f" ] || curl -fL -o "weights/$f" "$base/$f"
done
echo "weights ready"
