# MotherSeed

Browser-first co-op action RPG proof of concept built with:

- `Three.js + TypeScript` client
- `Colyseus + Node.js` authoritative server
- shared procedural item/combat model

## Workspace

- `packages/shared`: shared combat, content, and schema logic
- `packages/server`: Colyseus server and authoritative simulation
- `packages/client`: browser client, HUD, and network session

## Scripts

- `npm install`
- `npm run dev:server`
- `npm run dev:client`
- `npm run build`
