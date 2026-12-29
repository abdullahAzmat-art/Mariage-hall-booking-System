# Environment Variables Configuration

Please update your `.env` file with the following values:

## MongoDB Configuration
```
MONGO_URI=mongodb+srv://abdullahdevlife:31aug2007@cluster0.xqlt8.mongodb.net/marriage-hall-system
```

## Cloudinary Configuration
```
CLOUD_NAME=drvo4argt
CLOUD_API_KEY=389496494527717
CLOUD_API_SECRET=h7o7ZRzUthjj937Iv1yLmpWVRvU
```

## Complete .env file should look like:
```
MONGO_URI=mongodb+srv://abdullahdevlife:31aug2007@cluster0.xqlt8.mongodb.net/marriage-hall-system
SESSION_SECRET=<generate a private random secret of at least 32 bytes>
PORT=5000

CLOUD_NAME=drvo4argt
CLOUD_API_KEY=389496494527717
CLOUD_API_SECRET=h7o7ZRzUthjj937Iv1yLmpWVRvU
```

Set NODE_ENV=production and CLIENT_ORIGINS (comma-separated exact HTTPS frontend origins, including the API origin for same-origin requests). Production stores sessions in SESSION_MONGO_URI or MONGO_URI with a TTL index. Set TRUST_PROXY_HOPS only for the exact trusted reverse proxy depth, with HTTPS and direct access blocked. Use CROSS_SITE_COOKIE=true only across sites. Browsers may block third-party cookies. Prefer same-site hosting.

Development defaults to localhost ports 5173 and 3000, an ephemeral signing key and MemoryStore. SESSION_TTL_MS defaults to 28800000 (eight hours absolute). Send credentials and X-CSRF: 1 for writes. POST /api/auth/revoke-all invalidates all sessions for the signed-in account.
