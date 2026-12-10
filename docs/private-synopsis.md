# Temporary synopsis screening link

The canonical address is `https://www.5rps.jp/synopsis`. The HTML and images share one HTTPS Basic authentication realm. The desktop editor remains separate. The hosted reader loads artwork as needed and does not provide editing or saving.

This repository is public. Only the encrypted pack and its byte index belong in `synopsis-private/`. Keep plain story files, images, account files and generated environment configuration outside this checkout.

To prepare a replacement, run `python3 scripts/build-synopsis.py <standalone-html> <external-web-directory>` with ImageMagick available. From the repository root, run `node scripts/pack-synopsis.mjs <external-web-directory> <new-external-config-file> <account-file> [<account-file> ...]`. Each account file contains a username and password on separate lines. The generated mode-0600 configuration contains the content key and keyed credential verifiers. Set it as the sensitive Vercel production variable `SYNOPSIS_ACCESS_V1` using standard input. Deploy the matching encrypted pack in the same release. Keep the configuration out of command arguments, logs and Git. A deployment missing configuration refuses access.

Check anonymous and invalid credentials on both the HTML and an image URL before sharing. Then verify every intended account. To retire access, remove the route and pack and deploy again. Remove or protect old Vercel deployments if access to their historical URLs must also be revoked.
