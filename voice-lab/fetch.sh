#!/usr/bin/env bash
# the speech detector (Silero VAD, MIT), checked against the release's own checksum
set -e; cd "$(dirname "$0")"; mkdir -p models
curl -fL -o models/silero_vad.onnx https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx
echo "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6  models/silero_vad.onnx" | sha256sum -c
