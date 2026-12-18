# supermarket-management-frontend

This is a [Next.js](https://nextjs.org) project bootstrapped with [v0](https://v0.app).

## Built with v0

This repository is linked to a [v0](https://v0.app) project. You can continue developing by visiting the link below -- start new chats to make changes, and v0 will push commits directly to this repo. Every merge to `main` will automatically deploy.

[Continue working on v0 →](https://v0.app/chat/projects/prj_EgfX12QeQ7YB7yTv4vW0doFujVQI)

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Offline checkout tests

The offline checkout tests use synthetic IPC and fetch mocks only. Run them with the isolated config, which does not load the project-root `.env` and keeps temporary and cache files under `.tmp-offline/`:

```bash
TEMP="$PWD/.tmp-offline/tmp" TMP="$PWD/.tmp-offline/tmp" TMPDIR="$PWD/.tmp-offline/tmp" node node_modules/vitest/vitest.mjs run --config vitest.offline.config.mts
```

The desktop adapter sends each catalog row with the cart price snapshot from the existing checkout pricing. It fails closed when a catalog row has no snapshot, and it reads persisted items and payments back through `sales.get`, falling back to the rows it sent.

## Learn More

To learn more, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.
- [v0 Documentation](https://v0.app/docs) - learn about v0 and how to use it.
