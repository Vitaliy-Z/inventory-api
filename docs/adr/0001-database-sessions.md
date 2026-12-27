# Sessions live in the database

Employees authenticate with a random token in a cookie, and every session is a row in our database. We chose this over self-contained tokens such as JWT because deleting the row ends access immediately, with no revocation list to maintain. The price is a database lookup on every authenticated request, which is cheap with a local SQLite file.

## Consequences

- A session lasts a fixed seven days and is never extended, so an active employee still has to sign in again.
- The database stores only a hash of the token, so a leaked copy contains no usable sessions.
- Cookies are sent by the browser automatically, so CSRF protection matters. `SameSite=Lax` covers it only while the frontend and the API are on the same site.
