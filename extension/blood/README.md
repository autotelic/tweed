# tweed Blood core

The extension's card contract is compiled from Blood to a ~13 KB WebAssembly
module. `content.js` instantiates `tweed-wasm.js` at startup and asks it for:

- `tweed_catalog` — the six row slots, the two More-menu actions, and their
  plain titles/tooltips.
- `tweed_time_ago` — relative timestamps (`3d`, `4m`, ...).
- `tweed_avatar` — deterministic persona emoji from the session key.

## Build

Requires Blood (`~/.blood/bin/blood`) and `wasm-ld` (`brew install lld`).

```sh
sh extension/blood/build.sh
```

The script runs `blood test`, `blood check`, `blood lint`, builds the cdylib,
and regenerates `extension/tweed-wasm.js`. Reload the extension after building.

## Layout

- `main.blood` — exports and the slot/tooltip catalog.
- `main_tests.blood` — catalog, time, and avatar tests.
- `package.blood` — package manifest.
