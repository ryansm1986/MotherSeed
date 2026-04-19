# Asset Pack Workflow

MotherSeed keeps third-party packs in two layers:

- `assets/raw/*`: extracted source packs, not committed
- `packages/client/public/assets/packs/*`: staged runtime files and metadata, safe for the web client to consume

Google Drive folders and direct ZIP downloads can now be fetched automatically into `assets/raw`.

## Current starter packs

- `ultimate-fantasy-rts`
- `rpg-character-pack`
- `textured-fantasy-nature-pack`
- `ultimate-monsters`
- `kenney-castle-kit`

Their canonical source URLs live in `assets/packs.manifest.json`.

## Update process

1. Run `npm run assets:fetch` to populate `assets/raw/`.
2. Run `npm run assets:stage` to publish runtime files.
3. Check `packages/client/public/assets/packs/index.json` and the per-pack `pack.json` files.

If a provider changes later, update the manifest instead of touching scene code.

## Provider support

- `google-drive-folder`: crawls and mirrors a public Google Drive folder.
- `direct-zip`: downloads an official ZIP archive and extracts it into the pack raw directory.

## Publishing rules

- The staging script mirrors runtime-ready files only.
- Authoring files such as `.blend`, archives, and other non-runtime artifacts stay in `assets/raw`.
- Metadata is generated beside each staged pack:
  - `pack.json`
  - `SOURCES.txt`

## Commands

- `npm run assets:fetch`
- `npm run assets:sync`
- `npm run assets:stage`
- `npm run assets:stage:clean`

`assets:sync` fetches pack contents and stages runtime files in one pass.
The clean variant clears previously staged pack contents before republishing.
