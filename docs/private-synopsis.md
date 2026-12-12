# Temporary synopsis screening link

The canonical address is `https://www.5rps.jp/synopsis`. Visitors sign in with the bilingual form. A signed, secure HttpOnly cookie grants the reader and artwork for eight hours. The first visit uses the browser’s preferred English or Japanese language. A manual selection carries through to the reader. Signing out clears the cookie. The desktop editor remains separate. The hosted reader loads artwork as needed and does not provide editing or saving.

This repository is public. Only the encrypted pack and its byte index belong in `synopsis-private/`. Keep plain story files, images, account files and generated environment configuration outside this checkout.

## Release a reader update

Keep the sensitive Vercel production variables `SYNOPSIS_ACCESS_V2` and `SYNOPSIS_ACCESS_V1` unchanged during content and code releases. V2 verifies account credentials and signs sessions. V1 validates older sessions until they expire. A new deployment preserves the time left on each cookie.

1. Before deployment, sign in with each intended account and keep the sessions for verification.
2. For new content, run `python3 scripts/build-synopsis.py <standalone-html> <external-web-directory>` with ImageMagick available. Run `node scripts/pack-synopsis.mjs <external-web-directory> <new-external-key-file>` from the repository root.
3. Set only `SYNOPSIS_CONTENT_KEY` from that mode-0600 file using `vercel env update SYNOPSIS_CONTENT_KEY production --sensitive --yes < <new-external-key-file>`. Deploy the matching encrypted pack and index together. Code-only releases reuse the existing pack and content key. Keep secrets out of command arguments, logs and Git.
4. Use each pre-release session to load the reader and a protected image without signing in again. Check sign-out and fresh sign-in. Remove temporary session and key files after verification.

## Change account access

Only for explicit account provisioning or credential rotation, run `node scripts/create-synopsis-access.mjs <new-external-config-file> <account-file> [<account-file> ...]`. Each account file contains a username and password on separate lines. Set the sensitive production variable `SYNOPSIS_ACCESS_V2` using standard input. Replacing V2 invalidates existing V2 sessions. Retire any previous V1 access when revoking accounts.

Verify that an anonymous visitor sees only the sign-in form and cannot access an image URL. Verify that an incorrect password never issues a session. Then verify every intended account. To retire access, remove the route and pack and deploy again. Remove or protect old Vercel deployments if access to their historical URLs must also be revoked.
