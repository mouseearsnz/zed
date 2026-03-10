#!/usr/bin/env bash
# Download the all-MiniLM-L6-v2 ONNX model for local embeddings.
# Run from the src-tauri directory:
#   bash scripts/download-model.sh

set -euo pipefail

MODEL_DIR="$(cd "$(dirname "$0")/.." && pwd)/models/all-MiniLM-L6-v2"
MODEL_URL="https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/main/onnx/model.onnx"
TOKENIZER_URL="https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/main/tokenizer.json"

mkdir -p "$MODEL_DIR"

if [ -f "$MODEL_DIR/model.onnx" ] && [ -f "$MODEL_DIR/tokenizer.json" ]; then
  echo "✅ Model already downloaded at $MODEL_DIR"
  exit 0
fi

echo "⬇️  Downloading all-MiniLM-L6-v2 ONNX model (~87 MB)..."
curl -L -o "$MODEL_DIR/model.onnx" "$MODEL_URL"

echo "⬇️  Downloading tokenizer.json..."
curl -L -o "$MODEL_DIR/tokenizer.json" "$TOKENIZER_URL"

echo "✅ Model downloaded to $MODEL_DIR"
ls -lh "$MODEL_DIR"
