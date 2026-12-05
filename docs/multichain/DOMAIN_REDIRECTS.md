# Host-level HTTPS and non-WWW redirects — 404x1.xyz

Status: **PREPARED, NOT APPLIED.** No DNS record and no host setting was changed.

Canonical origin: `https://404x1.xyz/` (apex, HTTPS). Every other form redirects to it with a
permanent 301, path and query preserved.

| Request | Expected answer |
| --- | --- |
| `http://404x1.xyz/...` | `301 https://404x1.xyz/...` |
| `http://www.404x1.xyz/...` | `301 https://404x1.xyz/...` |
| `https://www.404x1.xyz/...` | `301 https://404x1.xyz/...` |
| `https://404x1.xyz/...` | `200` (serves the app) |

Only one hop is allowed between the first and last form: `http://www` must go straight to
`https://` apex, not to `https://www` first.

## 1. DNS records to request from the host

The redirects need `www` to resolve, so a `www` record must exist alongside the apex record.
**The target values must come from the hosting dashboard for this app.** Do not invent an A record,
an AAAA record or a CNAME target, and do not copy one from another project. Two shapes are possible
and only the host decides which:

- apex `A`/`AAAA` to the host's anycast addresses, plus `www` `CNAME` to the same host;
- apex and `www` both `CNAME`/`ALIAS` to the host-provided target (some hosts support apex ALIAS).

Until the owner supplies the values the host issues, this stays a documented step.

## 2. Cloudflare (recommended if DNS is at Cloudflare)

Both redirects are edge rules, so they work whatever hosts the app.

1. SSL/TLS → Overview → encryption mode **Full (strict)**.
2. SSL/TLS → Edge Certificates → **Always Use HTTPS: On** (this covers `http://404x1.xyz`).
3. Rules → Redirect Rules → Create rule, "www to apex":

```
When incoming requests match:
  Hostname equals www.404x1.xyz
Then:
  Type:      Dynamic
  Expression: concat("https://404x1.xyz", http.request.uri.path)
  Status code: 301
  Preserve query string: On
```

That single rule also catches `http://www.404x1.xyz`, because Cloudflare evaluates redirect rules
before the "Always Use HTTPS" upgrade, and the target is absolute `https://` apex. If the plan
upgrades `http://www` to `https://www` first, the rule still matches on hostname and redirects once.

## 3. Vercel (if the app is hosted there)

`vercel.json` at the repository root, then redeploy:

```json
{
  "redirects": [
    { "source": "/:path*", "has": [{ "type": "host", "value": "www.404x1.xyz" }], "destination": "https://404x1.xyz/:path*", "permanent": true }
  ]
}
```

Then in Project → Settings → Domains: add `404x1.xyz` as the primary domain and add
`www.404x1.xyz`; Vercel issues the 308/301 to the primary automatically. `http` to `https` is
handled by the platform certificate and the redirect above.

Note: the app is currently published on Base44 hosting. This block applies only if the owner moves
the site to Vercel, and it must not be added to this repository while Base44 serves the app.

## 4. Nginx

```nginx
# HTTP: every host, one hop to HTTPS apex
server {
    listen 80;
    listen [::]:80;
    server_name 404x1.xyz www.404x1.xyz;
    return 301 https://404x1.xyz$request_uri;
}

# HTTPS on www: one hop to apex, path and query preserved
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name www.404x1.xyz;
    ssl_certificate     /etc/letsencrypt/live/404x1.xyz/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/404x1.xyz/privkey.pem;
    return 301 https://404x1.xyz$request_uri;
}

# HTTPS on apex: serve the app
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name 404x1.xyz;
    ssl_certificate     /etc/letsencrypt/live/404x1.xyz/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/404x1.xyz/privkey.pem;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    # ... existing app location block, unchanged ...
}
```

The certificate must cover both names (`-d 404x1.xyz -d www.404x1.xyz`), or the `www` server block
fails the handshake before it can redirect.

## 5. Apache

```apache
<VirtualHost *:80>
    ServerName 404x1.xyz
    ServerAlias www.404x1.xyz
    Redirect permanent / https://404x1.xyz/
</VirtualHost>

<VirtualHost *:443>
    ServerName www.404x1.xyz
    SSLEngine on
    SSLCertificateFile    /etc/letsencrypt/live/404x1.xyz/fullchain.pem
    SSLCertificateKeyFile /etc/letsencrypt/live/404x1.xyz/privkey.pem
    Redirect permanent / https://404x1.xyz/
</VirtualHost>
```

## 6. Verification, after the owner authorises the change

```bash
curl -sSI http://404x1.xyz/ | head -3          # expect: 301, Location: https://404x1.xyz/
curl -sSI http://www.404x1.xyz/ | head -3      # expect: 301, Location: https://404x1.xyz/
curl -sSI https://www.404x1.xyz/ | head -3     # expect: 301, Location: https://404x1.xyz/
curl -sSI https://404x1.xyz/ | head -3         # expect: 200
curl -sSIL http://www.404x1.xyz/markets?x=1 | grep -c "^HTTP"   # expect: 2 hops, no more
```

Then confirm a path and a query survive the redirect (`/markets?x=1` must arrive as
`https://404x1.xyz/markets?x=1`), and re-check the canonical tag on the live page still reads
`https://404x1.xyz/...`.

## 7. What this app already does on its side

- Per-route canonical URLs use the apex origin.
- `index.html` deliberately carries no static canonical, so a route cannot be labelled as the home
  page.
- `robots.txt` declares the sitemap on the apex origin.
- Nothing in the app redirects hosts, and nothing here changed DNS.
