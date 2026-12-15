export PATH := $(HOME)/.cargo/bin:$(PATH)
SHELL := /usr/bin/env bash

FTXR_REPO ?= mpmbq2/ftxr-modem
FTXR_VERSION ?= v0.1.0
FTXR_DEBUG_BIN := target/debug/ftxr-modem
FTXR_RELEASE_BIN := target/release/ftxr-modem

.PHONY: help ui-deps ui-build ui-check ui-dev ftxr ftxr-release build build-debug test lint preflight run clean

help:
	@printf "Digi-Dx v2 Build & Task Targets\n"
	@printf "  make ui-deps      Install frontend npm dependencies\n"
	@printf "  make ui-check     Run TypeScript typecheck in ui/\n"
	@printf "  make ui-build     Build Vite + Preact SPA into ui/dist/\n"
	@printf "  make ui-dev       Start Vite dev server (proxies /api to :8788)\n"
	@printf "  make ftxr         Fetch cached prebuilt ftxr-modem into target/debug/\n"
	@printf "  make ftxr-release Fetch cached prebuilt ftxr-modem into target/release/\n"
	@printf "  make build        Build UI, fetch ftxr-modem, and compile release digi-dx binary\n"
	@printf "  make build-debug  Build UI, fetch ftxr-modem, and compile debug digi-dx binary\n"
	@printf "  make test         Fetch ftxr-modem, run Rust unit/integration tests, and UI typecheck\n"
	@printf "  make lint         Run rustfmt check, clippy (-D warnings), and shell script lint\n"
	@printf "  make preflight    Build debug binary and run digi-dx preflight\n"
	@printf "  make run          Build debug binary (with UI & ftxr-modem) and run digi-dx serve\n"
	@printf "  make clean        Remove Rust target/ and ui/dist/\n"

ui-deps:
	@if [[ -f ui/package-lock.json ]]; then \
		cd ui && npm ci; \
	else \
		cd ui && npm install; \
	fi

ui-check:
	cd ui && npx tsc --noEmit

ui-build:
	@if [[ ! -d ui/node_modules ]]; then $(MAKE) ui-deps; fi
	cd ui && npm run build

ui-dev:
	@if [[ ! -d ui/node_modules ]]; then $(MAKE) ui-deps; fi
	cd ui && npm run dev

ftxr:
	@FTXR_REPO="$(FTXR_REPO)" FTXR_VERSION="$(FTXR_VERSION)" bash scripts/fetch-ftxr.sh "$(FTXR_DEBUG_BIN)"

ftxr-release:
	@FTXR_REPO="$(FTXR_REPO)" FTXR_VERSION="$(FTXR_VERSION)" bash scripts/fetch-ftxr.sh "$(FTXR_RELEASE_BIN)"

build: ui-build ftxr-release
	cargo build --release

build-debug: ui-build ftxr
	cargo build

test: ftxr
	cargo test
	$(MAKE) ui-check

lint:
	cargo fmt --check
	cargo clippy --all-targets -- -D warnings
	bash -n scripts/install.sh scripts/fetch-ftxr.sh
	@if command -v shellcheck >/dev/null 2>&1; then \
		shellcheck scripts/install.sh scripts/fetch-ftxr.sh; \
	else \
		printf "Note: shellcheck not installed; skipped shellcheck (bash -n passed)\n"; \
	fi

preflight: build-debug
	./target/debug/digi-dx preflight

run: build-debug
	./target/debug/digi-dx serve

clean:
	cargo clean
	rm -rf ui/dist
