# Raw Asset Packs

Place extracted third-party asset packs here. This directory stays out of git except for this file.

Expected pack folders:

- `assets/raw/ultimate-fantasy-rts`
- `assets/raw/rpg-character-pack`
- `assets/raw/textured-fantasy-nature-pack`

Workflow:

1. Run `npm run assets:fetch` to download supported packs from their source provider.
2. Run `npm run assets:stage`.
3. Use the staged runtime files from `packages/client/public/assets/packs/<pack-id>/`.

The staging step publishes runtime-ready files only, leaving archives and authoring files in raw storage.
Use `npm run assets:stage:clean` when you want to wipe and republish staged pack outputs.
