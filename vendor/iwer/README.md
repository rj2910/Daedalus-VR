# IWER (Immersive Web Emulation Runtime), test use only

Meta's WebXR emulator. It pretends to be a Meta Quest 3 with two Touch Plus
controllers so the app can be driven and checked in an ordinary browser.
Only `tools/xr-test.html` loads it. The live `index.html` never does, and
`tools/check-xr-test.mjs` fails if that changes.

| | |
|---|---|
| Package | `iwer` 2.10.0 (MIT), https://github.com/meta-quest/immersive-web-emulation-runtime |
| Source | https://registry.npmjs.org/iwer/-/iwer-2.10.0.tgz |
| Tarball sha1 | `ccf2804e7e8d9d553e1d90e8e2cee245b2dd56d9` (matches the registry's published `shasum`) |
| Tarball integrity | `sha512-PPra8HpXayKegQtOF/FonGl+/k7R85Qllh+XzVmtx8PCcpdbgKiOaCegS0ZaCGFD0d4+5pJp4m6ZoTV0JxClmA==` (matches the registry) |
| File kept | `package/build/iwer.module.js`, unmodified |
| Size | 1,066,032 bytes |
| sha256 | `32edbf63109ed5a5ff1c94153442284cf497b30ee7c75a39da3955a454e8a65d` |
| LICENSE sha256 | `da6d3703ed11cbe42bd212c725957c98da23cbff1998c05fa4b3d976d1a58e93` |

The ES-module build is self-contained: it has no `import` statements. It
already bundles the package's two runtime dependencies, each with its licence
header kept in the file:

- gl-matrix 3.4.3 (MIT)
- webxr-layers-polyfill 1.1.0 (Apache-2.0, © Facebook, Inc. and its affiliates)

To check the file:

```bash
shasum -a 256 vendor/iwer/iwer.module.js
```
