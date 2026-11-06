#!/bin/sh
set -eu
ARABIC_APP_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
export OLLAMA_MODELS="$ARABIC_APP_ROOT/.local/ollama/models"
export OLLAMA_HOST=127.0.0.1:11434
exec "$ARABIC_APP_ROOT/.local/ollama/Ollama.app/Contents/Resources/ollama" "$@"
