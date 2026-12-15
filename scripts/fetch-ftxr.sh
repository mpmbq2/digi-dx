#!/usr/bin/env bash
set -euo pipefail

# Fetch and cache the prebuilt ftxr-modem release binary for local dev/build targets.
# Usage: scripts/fetch-ftxr.sh <dest-path>

DEST_PATH="${1:-target/debug/ftxr-modem}"
FTXR_REPO="${FTXR_REPO:-mpmbq2/ftxr-modem}"
FTXR_VERSION="${FTXR_VERSION:-v0.1.0}"

if [[ "${SKIP_FTXR:-0}" == "1" || "${DIGI_DX_NO_FTXR:-0}" == "1" ]]; then
  printf '[ftxr] Skipping ftxr-modem fetch (SKIP_FTXR=1)\n'
  exit 0
fi

if [[ -n "${DIGI_DX_FTXR_PATH:-}" ]]; then
  if [[ ! -x "${DIGI_DX_FTXR_PATH}" ]]; then
    printf '[ftxr] ERROR: DIGI_DX_FTXR_PATH is set to %s, which is not executable\n' "${DIGI_DX_FTXR_PATH}" >&2
    exit 1
  fi
  printf '[ftxr] Using DIGI_DX_FTXR_PATH=%s (skipping download)\n' "${DIGI_DX_FTXR_PATH}"
  exit 0
fi

raw_os="$(uname -s)"
case "$raw_os" in
  Linux) os_name="linux" ;;
  Darwin) os_name="darwin" ;;
  *)
    printf '[ftxr] ERROR: Unsupported OS: %s\n' "$raw_os" >&2
    exit 1
    ;;
esac

raw_arch="$(uname -m)"
case "$raw_arch" in
  x86_64 | amd64) arch_norm="x86_64" ;;
  aarch64 | arm64) arch_norm="aarch64" ;;
  *)
    printf '[ftxr] ERROR: Unsupported architecture: %s\n' "$raw_arch" >&2
    exit 1
    ;;
esac

cache_bin="target/ftxr-cache/${FTXR_VERSION}/${os_name}-${arch_norm}/ftxr-modem"

if [[ ! -x "$cache_bin" ]] || ! "$cache_bin" --version --json >/dev/null 2>&1; then
  tarball="ftxr-modem-${FTXR_VERSION}-${os_name}-${arch_norm}.tar.gz"
  base_url="https://github.com/${FTXR_REPO}/releases/download/${FTXR_VERSION}"
  tarball_url="${base_url}/${tarball}"
  sums_url="${base_url}/SHA256SUMS"

  tmp_dir="$(mktemp -d)"
  trap 'rm -rf "$tmp_dir"' EXIT

  printf '[ftxr] Downloading %s...\n' "$tarball_url"
  curl -fsSL "$tarball_url" -o "$tmp_dir/$tarball"
  curl -fsSL "$sums_url" -o "$tmp_dir/SHA256SUMS"

  expected_line="$(grep -E "^[0-9a-f]{64}  ${tarball}\$" "$tmp_dir/SHA256SUMS" || true)"
  if [[ -z "$expected_line" ]]; then
    printf '[ftxr] ERROR: Checksum for %s not found in SHA256SUMS\n' "$tarball" >&2
    exit 1
  fi

  if command -v sha256sum >/dev/null 2>&1; then
    (cd "$tmp_dir" && printf '%s\n' "$expected_line" | sha256sum -c --status -)
  elif command -v shasum >/dev/null 2>&1; then
    (cd "$tmp_dir" && printf '%s\n' "$expected_line" | shasum -a 256 -c - >/dev/null)
  else
    printf '[ftxr] ERROR: Neither sha256sum nor shasum found for SHA-256 verification\n' >&2
    exit 1
  fi

  tar -xzf "$tmp_dir/$tarball" -C "$tmp_dir"
  extracted_bin="$(find "$tmp_dir" -type f -name ftxr-modem | head -n 1 || true)"
  if [[ -z "$extracted_bin" || ! -f "$extracted_bin" ]]; then
    printf '[ftxr] ERROR: Archive %s did not contain ftxr-modem executable\n' "$tarball" >&2
    exit 1
  fi

  chmod 0755 "$extracted_bin"
  if ! "$extracted_bin" --version --json >/dev/null 2>&1; then
    printf '[ftxr] ERROR: Downloaded ftxr-modem failed --version --json probe\n' >&2
    exit 1
  fi

  mkdir -p "$(dirname "$cache_bin")"
  install -m 0755 "$extracted_bin" "$cache_bin"
fi

if [[ ! -x "$DEST_PATH" ]] || ! cmp -s "$cache_bin" "$DEST_PATH"; then
  mkdir -p "$(dirname "$DEST_PATH")"
  install -m 0755 "$cache_bin" "$DEST_PATH"
  printf '[ftxr] Installed %s -> %s\n' "$cache_bin" "$DEST_PATH"
else
  printf '[ftxr] Up to date: %s\n' "$DEST_PATH"
fi
