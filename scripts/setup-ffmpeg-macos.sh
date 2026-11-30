#!/usr/bin/env bash
# Downloads static Apple Silicon (aarch64-apple-darwin) FFmpeg & FFprobe sidecar binaries for Synkcut Tauri bundle.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN_DIR="${ROOT_DIR}/src-tauri/binaries"
TARGET_TRIPLE="${1:-aarch64-apple-darwin}"

FFMPEG_OUT="${BIN_DIR}/ffmpeg-${TARGET_TRIPLE}"
FFPROBE_OUT="${BIN_DIR}/ffprobe-${TARGET_TRIPLE}"

mkdir -p "${BIN_DIR}"

if [[ -x "${FFMPEG_OUT}" && -x "${FFPROBE_OUT}" ]]; then
  echo "[Synkcut] Sidecar FFmpeg & FFprobe (${TARGET_TRIPLE}) sudah siap."
  exit 0
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

echo "[Synkcut] Menyiapkan FFmpeg & FFprobe static binary untuk macOS (${TARGET_TRIPLE})..."

# Source 1: Martin Riedl static Apple Silicon / macOS builds (native arm64 with h264_videotoolbox)
if [[ "${TARGET_TRIPLE}" == "aarch64-apple-darwin" ]]; then
  FFMPEG_URL="https://ffmpeg.martin-riedl.de/redirect/latest/macos/arm64/release/ffmpeg.zip"
  FFPROBE_URL="https://ffmpeg.martin-riedl.de/redirect/latest/macos/arm64/release/ffprobe.zip"
else
  FFMPEG_URL="https://ffmpeg.martin-riedl.de/redirect/latest/macos/amd64/release/ffmpeg.zip"
  FFPROBE_URL="https://ffmpeg.martin-riedl.de/redirect/latest/macos/amd64/release/ffprobe.zip"
fi

download_ok=1
if curl -fsSL "${FFMPEG_URL}" -o "${TMP_DIR}/ffmpeg.zip" && curl -fsSL "${FFPROBE_URL}" -o "${TMP_DIR}/ffprobe.zip"; then
  unzip -qo "${TMP_DIR}/ffmpeg.zip" -d "${TMP_DIR}/ff"
  unzip -qo "${TMP_DIR}/ffprobe.zip" -d "${TMP_DIR}/fp"
  if [[ -f "${TMP_DIR}/ff/ffmpeg" && -f "${TMP_DIR}/fp/ffprobe" ]]; then
    cp "${TMP_DIR}/ff/ffmpeg" "${FFMPEG_OUT}"
    cp "${TMP_DIR}/fp/ffprobe" "${FFPROBE_OUT}"
    chmod +x "${FFMPEG_OUT}" "${FFPROBE_OUT}"
    download_ok=0
  fi
fi

# Fallback: copy from Homebrew if installed on local Mac
if [[ "${download_ok}" -ne 0 ]]; then
  echo "[Synkcut] Fallback: memeriksa FFmpeg dari Homebrew..."
  if command -v ffmpeg >/dev/null 2>&1 && command -v ffprobe >/dev/null 2>&1; then
    cp "$(command -v ffmpeg)" "${FFMPEG_OUT}"
    cp "$(command -v ffprobe)" "${FFPROBE_OUT}"
    chmod +x "${FFMPEG_OUT}" "${FFPROBE_OUT}"
  else
    echo "[Synkcut] Gagal mengunduh static binary dan Homebrew ffmpeg tidak ditemukan." >&2
    echo "          Install manual via: brew install ffmpeg" >&2
    exit 1
  fi
fi

echo "[Synkcut] Berhasil memasang:"
echo "  - ${FFMPEG_OUT}"
echo "  - ${FFPROBE_OUT}"
"${FFMPEG_OUT}" -version | head -n 1
