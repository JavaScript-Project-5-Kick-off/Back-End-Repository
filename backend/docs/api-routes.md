# BoSoNa API routes

| Method | Route | Authentication | Purpose |
|---|---|---|---|
| GET | `/api/health` | None | Database health |
| POST | `/api/auth/register` | None | Register a customer |
| POST | `/api/auth/login` | None | Log in and receive a bearer token |
| GET | `/api/auth/me` | Bearer | Current user |
| GET, POST | `/api/buses` | POST: company/admin | List, add buses |
| PUT, DELETE | `/api/buses/:id` | Company/admin | Update or delete a bus |
| GET, POST | `/api/routes` | POST: company/admin | List or add routes |
| PUT, DELETE | `/api/routes/:id` | Company/admin | Update or delete a route |
| GET, POST | `/api/schedules` | POST: company/admin | List or add trips/schedules |
| PUT, DELETE | `/api/schedules/:id` | Company/admin | Update or delete a schedule |
| GET | `/api/cities` | None | List cities |
| GET | `/api/trips` | None | Search trips |
| GET | `/api/trips/:id/seats` | None | Get booked seats |
| POST | `/api/bookings` | Optional bearer | Create a booking |
| GET | `/api/bookings/my` | Bearer | Logged-in customer trips |
| GET | `/api/bookings/:code` | None | Ticket lookup |
| POST | `/api/bookings/:code/cancel` | None | Cancel an eligible booking |
| POST | `/api/payments` | None | Confirm a simulated payment |
| GET | `/api/company/bookings` | Company/admin | Company booking list |
| GET | `/api/admin/reports` | Admin | Sales report |
| GET | `/api/admin/finance` | Admin | Booking income, expenses, and net outcome |
| POST | `/api/admin/expenses` | Admin | Record an expense |
| PUT, DELETE | `/api/admin/expenses/:id` | Admin | Update or delete an expense |
| GET | `/api/admin/users` | Admin | User list |
| PUT, DELETE | `/api/admin/users/:id` | Admin | Update or delete a user |
| GET, POST | `/api/admin/companies` | Admin | List or add companies |
| PUT, DELETE | `/api/admin/companies/:id` | Admin | Update or delete a company |
| GET | `/api/admin/bookings` | Admin | List all bookings |
| PUT, DELETE | `/api/admin/bookings/:id` | Admin | Update or delete a booking |
| POST | `/api/contact` | None | Send a contact message |
