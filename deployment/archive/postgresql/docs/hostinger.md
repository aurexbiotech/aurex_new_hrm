# Hostinger web runtime

For a fresh rollout of all services, follow the [deployment sequence](../deployment/README.md). This page describes only the Hostinger web process.

The repository root is a pnpm workspace, not the Next.js application directory. The root now declares `main: server.js` and `start: node server.js`. The existing `pnpm run build` command builds the workspace with Webpack and packages the Next.js standalone server plus browser assets into `dist/hostinger`.

## Set these values in the existing Hostinger deployment

| Hostinger setting            | Value                                      |
| ---------------------------- | ------------------------------------------ |
| Branch                       | `main`                                     |
| Framework / application type | `Next.js` (or `Other` with explicit entry) |
| Runtime                      | Node.js                                    |
| Node.js version              | **24.x**                                   |
| Repository root directory    | `./`                                       |
| Package manager              | pnpm                                       |
| Build command                | `pnpm run build`                           |
| Output directory             | `dist/hostinger`                           |
| Entry file                   | `server.js`                                |
| Start command, if requested  | `pnpm start`                               |

The launcher is present in both the repository root and the output folder. It resolves the generated server relative to its own location, sets `NODE_ENV=production`, binds the web server to `0.0.0.0`, and honors `PORT` (default `3000`). It emits startup logs and a clear error for a missing artifact or a runtime other than Node 24.

The published output also preserves the standard Next.js adapter layout: `dist/hostinger/standalone/server.js` and `dist/hostinger/static`. The standalone launcher resolves the monorepo's actual server at `standalone/apps/web/server.js`; the assets also exist under `standalone/apps/web/.next/static` for direct Node.js startup. The Next.js preset selects its own entry and may ignore the manually entered `server.js` setting.

If the build log prints `Hostinger web output` and `Build completed` before `Next.js build produced no standalone server or static output`, compilation and project packaging succeeded. That error comes from the host's framework output processing, so verify the saved output directory is `dist/hostinger` and inspect its `standalone` and `static` directories rather than changing SWC bindings.

Changing `.nvmrc`, `.node-version`, or `engines` does not override an existing Node.js 22 selection saved in Hostinger. Change the version in Hostinger's redeployment settings. Source metadata helps discovery but cannot modify saved hosting settings, root/output fields, or the selected entry file.

## Runtime environment

For this website, set `APP_ORIGIN=https://original-hotpink-cattle-38.hostingersite.com`. Set `API_URL` to the actual separately deployed API URL. The web app also needs its PostgreSQL session connection, `SESSION_KEY`, and the applicable Cognito configuration. Do not import the workstation's localhost database configuration.

The web entry does not start the API, worker, PostgreSQL or antivirus daemon. Those services still need their own deployment and credentials. A successful login-page request only verifies that the web process and its assets are running.

## Verify after redeployment

The launcher uses an async startup function rather than top-level `await`, so a managed host can load it with `require()` on Node.js 24. `pnpm test:web-start` tests that loader as well as direct Node.js entry points. Startup failures are written to stderr with `[AUREX web] Startup failed:`.

1. Runtime logs should include `[AUREX web] Starting ... on 0.0.0.0:3000` (or the provided port) and Next.js readiness output.
2. `/api/health` should return `{"status":"ok","service":"web"}`.
   This proves only that the web process is live. `/api/health/ready` additionally requires valid sign-in configuration, access to the session table and a successful upstream API readiness response. It returns 503 until those checks pass. It does not verify worker processing, cloud permissions or a full Cognito sign-in.
3. `/login` should render with its CSS and JavaScript assets returning HTTP 200.
4. Test organization sign-in and authenticated API requests only after database, API and identity configuration is complete.

If publishing completes but every route (including `/api/health`) returns 503, inspect **Runtime logs** or `domains/<domain>/hbuilds/current/nodejs/stderr.log`. Build logs do not contain the live process's startup error. Check the actual runtime error before changing build settings again; a 503 alone does not identify missing dependencies, loader errors, port conflicts, or resource limits.

Build this artifact on the deployment operating system. Next.js standalone output may contain non-relocatable Windows junctions during local Windows builds; the Linux hosting build generates its own runtime files. Secrets in `.env` files are excluded by the packaging step and must be provided through Hostinger environment variables.

References: [Hostinger Node.js deployment](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/), [monorepo deployment](https://www.hostinger.com/support/how-to-deploy-monorepos-with-npm-yarn-or-pnpm-on-hostinger/), and [Next.js standalone output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output).
