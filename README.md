# BRACU Chaka

Ride sharing for BRAC University students and faculty. Passengers request a ride or book a seat on a planned one, and approved drivers accept requests and offer rides.

- `api/`: Express API, MongoDB (Mongoose), Socket.IO
- `client/`: React, Vite, Tailwind CSS

## Run it locally

You need Node.js 20.19 or newer, and a MongoDB database (local, or a separate Atlas database for development).

```bash
cd api
npm install
cp .env.example .env      # then fill in MONGO_URI and JWT_SECRET
npm run admin:create      # creates the first admin and prints the password once
npm run dev               # http://localhost:5001
```

In a second terminal:

```bash
cd client
npm install
npm run dev               # http://localhost:5173
```

The admin panel is at `/admin/login`.

## Environment variables

Set these in `api/.env` locally, and in the project settings on the host. Never commit `api/.env`.

| Name | Needed | Purpose |
|---|---|---|
| `MONGO_URI` | yes | MongoDB connection string |
| `JWT_SECRET` | yes | Signs logins. At least 32 random characters |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | for profile photos | Without them, photo upload is refused with a clear message |
| `CLIENT_ORIGIN` | only if the client is on another domain | Allowed origins, separated by commas |
| `TRUST_PROXY` | only behind your own reverse proxy | Set to `1`. Automatic on Vercel |
| `PORT` | no | Defaults to 5001 |

The client needs no variables when it shares a domain with the API. Otherwise set `VITE_API_URL` (ending in `/api`) and `VITE_SOCKET_URL`, and add that domain to `connect-src` in `vercel.json`.

## Checks

```bash
cd api && npm test                        # uses a temporary in-memory MongoDB
cd client && npm run lint && npm run build
```

The first `npm test` downloads a MongoDB binary, which can take a few minutes.

## Admin accounts

```bash
cd api
npm run admin:create [username]   # new admin
npm run admin:reset [username]    # new password, and signs out old sessions
```

Both use `ADMIN_PASSWORD` if it is set (at least 12 characters). Otherwise they generate a password and show it once. They change whichever database `MONGO_URI` points at.

## Deploying to Vercel

1. Add the variables above in Project Settings, Environment Variables.
2. Deploy. `vercel.json` sends `/api` to the API and everything else to the client.

Vercel functions cannot hold Socket.IO connections open, so there the pages refresh themselves every few seconds instead. On a normal Node server, updates are instant.

## How a ride works

1. A passenger requests a ride. The server works out the fare from the distance.
2. A driver accepts. The passenger sees the bike, its plate and a 4-digit PIN.
3. The passenger reads the PIN to the driver, who enters it to start the ride.
4. Both confirm the end. If only one does, the ride closes by itself after 30 minutes.

The SOS button sends the user's location and ride details to the Emergencies tab of the admin panel. It does not call the police or campus security, so an admin has to be watching.
