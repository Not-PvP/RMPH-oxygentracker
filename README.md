# RMPH Oxygen Tracker

React website + Express API + Postgres database. One service serves both the site and the API.

## Run it on your computer
1. Install Node 20+ and Postgres, create an empty database.
2. `npm install`
3. `npm run build`, then `DATABASE_URL=... npm start` and open http://localhost:3001

For development use two terminals: `npm run dev:server` and `npm run dev`.

## Put it online (Railway or Render)
1. Push this folder to a GitHub repo.
2. Create a Postgres database on the host and a web service from the repo.
3. Build command: `npm install && npm run build`   Start command: `npm start`
4. Environment variables:
   - `DATABASE_URL`  from the host's Postgres
   - `TOKEN_SECRET`  any long random text (keeps people logged in across restarts)
   - `APP_PASSWORD`  optional. If not set the password is `cpu2023`. Setting it on the host keeps the password out of the code.
5. A new deployment starts completely empty and is ready to use. Nothing is imported automatically.

Optional: `npm run seed:november` imports the November 2026 tanks and counts (only needed if you want that history in the app; it stops if there are already records).

## Password
Every visitor must enter the password before any data is sent. The password is checked on the server, 5 wrong tries lock that connection for 15 minutes, and the login is forgotten when the browser tab is closed.

## How the numbers work (matches the hospital sheet)
- Total = Beg Bal + Delivery. End Bal = Total − Return. End Bal carries to the next day's Beg Bal.
- MO2 delivery is counted from the tank numbers typed in Deliver. Days with no tank numbers use the delivery count typed in Daily (used for Portable).
- Return, Replace and Pull Out are typed in Daily. Replace and Pull Out are for the record only, as on the paper sheet.
- ABG is counts only: Beg Bal + Delivered − Consumed = End Bal, per day.
- "Starting balances" in Daily sets the first day and the opening MO2, Portable and ABG counts (November: MO2 390, Portable 19, ABG 0).
- Dates are stored as plain text (YYYY-MM-DD), so time zones can never shift a date.
