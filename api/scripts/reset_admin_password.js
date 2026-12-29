// Sets a new admin password and signs out old sessions.   npm run admin:reset [username]
require('./adminAccount').run({ allowExisting: true });
