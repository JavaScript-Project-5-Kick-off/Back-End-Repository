# BoSoNa Backend

The backend is a Node.js and Express REST API backed by MySQL-compatible SQL storage. It handles authentication, bus and route data, schedules, seat reservations, bookings, simulated payments, and admin reports.

## Requirements

- Node.js 18 or newer
- MySQL 8 or a compatible MariaDB server
- npm

## Configure and run

From this directory in PowerShell:

```powershell
npm.cmd install
Copy-Item .env.example .env
```

Edit `.env` to match your local database:

```dotenv
PORT=3000
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=
DB_NAME=bosona
SESSION_SECRET=replace-with-a-long-random-secret
```

Set `SESSION_SECRET` to a long, random value and keep it private. Session tokens are signed and remain valid across API restarts while this value stays unchanged. If it is unset, the API generates a random secret and warns that sessions will reset when the API restarts.

Start the database, then initialize the schema and development sample data:

```powershell
npm.cmd run setup
npm.cmd start
```

The API listens at `http://localhost:3000`. Check `http://localhost:3000/api/health` for the database connection status.

> **Warning:** `npm run setup` is a development reset. `server/schema.sql` drops and recreates the BoSoNa tables before seeding them. It deletes existing data in those tables.

## Seed data and demo accounts

The setup command creates six cities, sample routes, buses, a company, and 14 days of sample trips, along with these demo accounts:

| Role | Email | Password |
|---|---|---|
| Customer | `customer@bosona.test` | `customer123` |
| Bus company | `company@bosona.test` | `company123` |
| Admin | `admin@bosona.test` | `admin123` |

Passwords are stored as salted Scrypt hashes. The credentials are for local development only.

## Authentication and access

Register with `POST /api/auth/register` to create a customer account. Log in using `POST /api/auth/login`; authenticated endpoints use the returned token, which expires after seven days:

```http
Authorization: Bearer <token>
```

Company accounts can manage their own buses and schedules and view company bookings. Admin endpoints are restricted to the admin role.

The admin finance report treats paid booking payments as income, records expenses entered by administrators, and calculates net outcome as income minus expenses. On an existing database, the first finance API request creates the expenses table if it is missing; it does not reset existing tables or data.

## Booking rules

- A seat is unique per trip. A database unique key prevents duplicate bookings, including simultaneous requests.
- Customers can book up to six seats per request.
- The cancellation policy allows cancellation more than 24 hours before departure; cancelled seats are released.
- Payments are simulated. There is no real payment provider integration.

## API reference and testing

- [API route reference](docs/api-routes.md)
- [Postman collection](postman/BoSoNa.postman_collection.json)

Import the collection into Postman and set its `base` variable if the API is not at `http://localhost:3000`. Seeded trip IDs and seat availability change as trips pass or seats are booked, so choose an upcoming trip and a free seat when running booking examples.

## File structure

- `server/server.js` - Starts the Express API server.
- `server/app.js` - Configures Express middleware and mounts the API routes.
- `server/routes/` - Defines the API endpoints, grouped by feature; admin endpoints are in `server/routes/admin/`.
- `server/lib/` - Shared helpers for HTTP handling, trip queries, and finance.
- `server/middleware/` - Request middleware, including authentication and role checks.
- `server/db.js` - MySQL connection pool.
- `server/schema.sql` - database and table definitions.
- `server/seed.js` - development schema reset and sample data.

This project is intended for demonstration and coursework. Before public deployment, configure secure credentials, HTTPS, persistent session/token handling, restricted CORS, and a real payment integration if required.
