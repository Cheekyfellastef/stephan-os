# Quest icon assets

The Quest PWA requires 192x192 and 512x512 PNG icons. This repository's strict PR clean guard rejects committed image and binary artifacts, so the PNG files are generated deterministically during packaging rather than stored in source control.

Source specification:

```text
apps/spatial-bridge/icons/icon-source.json
```

Generator:

```text
node apps/spatial-bridge/tools/build-icons.mjs
```

The command creates:

```text
apps/spatial-bridge/icons/icon-192.png
apps/spatial-bridge/icons/icon-512.png
```

The ordinary local `npm run stephanos:build` runs this generator after the
Vite build into `apps/stephanos/dist/spatial-bridge/icons`. The local static
server maps the two existing `/apps/spatial-bridge/icons/icon-192.png` and
`/apps/spatial-bridge/icons/icon-512.png` URLs to that generated output. This keeps
the PWA manifest and service worker paths stable without writing binary assets
into the source tree. Hosted Pages packaging generates the same assets directly
in its output directory. The legacy source output paths remain ignored, but
strict canonical source proof continues to reject them if present.

Use a temporary output directory for source verification without dirtying the worktree:

```text
node apps/spatial-bridge/tools/build-icons.mjs --output-dir tmp/spatial-bridge-icons
```

The generated icon is an original Stephanos bridge mark: a luminous captain core, curved bridge arcs, and two restrained status lights. Generated PNGs must remain uncommitted.
