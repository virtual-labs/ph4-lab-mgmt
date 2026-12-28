# Shared assets

Every lab and experiment page needs the same CSS, scripts and fonts: Bootstrap,
Font Awesome, KaTeX and this repository's own `assets/` folder. Production
builds link to one copy at `https://cdn.vlabs.ac.in/shared-assets` instead of
putting a copy in every experiment. A browser downloads each file once and
reuses it in every lab.

## Layout of the store

Paths are relative to `https://cdn.vlabs.ac.in/shared-assets/`:

| Path | Contents |
|---|---|
| `lib/<library>/<version>/` | a third-party library, taken from the npm package in `package.json` |
| `page/<hash>/` | this repository's `assets/`; the hash changes when any of its files does |

Every path contains a version, so a published file never changes. Browsers can
therefore keep it for a year (`Cache-Control: public, max-age=31536000, immutable`).

**Never delete files from the store.** Labs that are already deployed keep
linking to the versions they were built with.

`shared_assets.js` holds the list of libraries and files.

## Choosing where the files come from

| Option | Pages use | Default for |
|---|---|---|
| `--assets=cdn` | the store | `--env=production` |
| `--assets=local` | a copy in the build, in `assets/shared/` | `--env=testing`, `--env=local` |

Set the `VLAB_ASSETS_URL` environment variable to use another store.

A build with `--assets=cdn` first checks that the store has every file it needs
and allows other sites to use them. If not, it stops with an error, and nothing
is deployed. `--assets=local` builds without the store.

## What the CDN must provide

The store is the `shared-assets` folder of the bucket behind
`cdn.vlabs.ac.in`. That site also serves other projects, such as
`bug-report/` and `config/`, so never publish outside the folder.

The site already does what the store needs. Keep these settings:

- **`Access-Control-Allow-Origin: *`** on requests from other sites. Without it,
  browsers block the fonts and scripts.
- **Compression**, for the CSS and scripts.

If the bucket or folder changes, update `ASSETS_TARGET` in
`.github/workflows/publish-assets.yml` and `ASSETS_URL` in `config.js`.

## Publishing

The *Publish shared assets* workflow runs when `assets/`, `package-lock.json` or
`shared_assets.js` changes on `master`. It can also be started by hand. It needs
the `AWS_PROD_ACCESS_KEY_ID` and `AWS_PROD_SECRET_ACCESS_KEY` secrets. Their AWS
user needs `s3:ListBucket` on the `cdn.vlabs.ac.in` bucket and `s3:PutObject` on
`shared-assets/*` in it.

To publish from a computer that is signed in to AWS:

```sh
npm ci
npm run export-assets
aws s3 sync dist/shared-assets s3://cdn.vlabs.ac.in/shared-assets --size-only \
  --cache-control "public, max-age=31536000, immutable"
npm run check-assets
```

## Updating a library

1. Run `npm install <package>@latest`.
2. Run `npm test`, and look at a few pages of a local build.
3. Merge to `master`, and wait for *Publish shared assets* to finish.

Labs use the new version from their next deploy.

## Links in simulations

A simulation can link to a file of `assets/` by its path in the build, such as
`../assets/css/common-styles.css`. The build keeps a copy of the files that
simulations mention, so these links work as before.

Builds no longer contain local copies of Bootstrap, Font Awesome, jQuery, KaTeX
or the GitHub Markdown styles. If a simulation links to one of them, the build
fails and names the address to use instead.

## Deploying labs

Labs deploy through `ph3-lab-deploy-S3.yml` in
[vlabs-workflows](https://github.com/virtual-labs/vlabs-workflows). The new
version is in `deploy/vlabs-workflows/` here. It sets how long browsers keep a
lab's own files, which don't have versions in their paths:

| Files | Kept for |
|---|---|
| pages and JSON | 5 minutes |
| CSS and scripts | 1 hour |
| images and everything else | 1 day |
| service workers (`sw.js`) | always checked for a new version |

### Trying it on one lab

Every lab calls `ph3-lab-deploy-S3.yml` from the `main` branch, so a change there
affects all labs at their next deploy. `ph3-lab-deploy-S3-test.yml` has the same
steps, but builds with ph4-lab-mgmt-test, and labs only use it if they ask for
it. Try one lab first:

1. Publish the assets.
2. Put `ph3-lab-deploy-S3-test.yml` on `main` in vlabs-workflows.
3. On a branch of one lab, change `.github/workflows/main.yml`:

   ```yaml
   jobs:
     call-workflow-A:
       uses: virtual-labs/vlabs-workflows/.github/workflows/ph3-lab-deploy-S3-test.yml@main
       secrets: inherit
   ```

4. Run the workflow from that branch, and check the lab. **This deploys to the
   lab's real address.** To undo it, run the workflow again from `master`.

### Switching every lab

1. Merge `ph3-lab-deploy-S3.yml` to `main` in vlabs-workflows. It also works with the
   previous version of this tool.
2. Merge this tool to `master` in ph4-lab-mgmt.

In the other order, deploys fail until the workflow is updated, because the
current one uses Node 18.

Don't merge this version to `master` in ph3-lab-mgmt yet. Experiments' own
workflows clone that branch and use Node 12, 16 or 22, and
`ph3-lab-deploy-S3-no-auth.yml` in vlabs-workflows clones it on Node 18. They
all need Node 22 or later first.
