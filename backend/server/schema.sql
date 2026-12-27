CREATE DATABASE IF NOT EXISTS bosona CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE bosona;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS contact_messages;
DROP TABLE IF EXISTS expenses;
DROP TABLE IF EXISTS booking_seats;
DROP TABLE IF EXISTS bookings;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS schedules;
DROP TABLE IF EXISTS routes;
DROP TABLE IF EXISTS buses;
DROP TABLE IF EXISTS trips;
DROP TABLE IF EXISTS cities;
DROP TABLE IF EXISTS bus_companies;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE cities (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(60) NOT NULL UNIQUE
);

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('customer','company','admin') NOT NULL DEFAULT 'customer',
  company_id INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE bus_companies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  phone VARCHAR(30) NULL,
  owner_id INT NULL,
  FOREIGN KEY (owner_id) REFERENCES users(id)
);

ALTER TABLE users ADD CONSTRAINT fk_user_company FOREIGN KEY (company_id) REFERENCES bus_companies(id);

CREATE TABLE buses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  company_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  plate_number VARCHAR(30) NOT NULL,
  bus_type VARCHAR(40) NOT NULL,
  total_seats INT NOT NULL DEFAULT 32,
  FOREIGN KEY (company_id) REFERENCES bus_companies(id)
);

CREATE TABLE routes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  origin_id INT NOT NULL,
  destination_id INT NOT NULL,
  duration_minutes INT NOT NULL,
  FOREIGN KEY (origin_id) REFERENCES cities(id),
  FOREIGN KEY (destination_id) REFERENCES cities(id)
);

CREATE TABLE trips (
  id INT AUTO_INCREMENT PRIMARY KEY,
  company_id INT NULL,
  bus_id INT NULL,
  origin_id INT NOT NULL,
  destination_id INT NOT NULL,
  depart_at DATETIME NOT NULL,
  arrive_at DATETIME NOT NULL,
  price DECIMAL(6,2) NOT NULL,
  bus_type VARCHAR(40) NOT NULL DEFAULT 'Standard',
  total_seats INT NOT NULL DEFAULT 32,
  FOREIGN KEY (company_id) REFERENCES bus_companies(id),
  FOREIGN KEY (bus_id) REFERENCES buses(id),
  FOREIGN KEY (origin_id) REFERENCES cities(id),
  FOREIGN KEY (destination_id) REFERENCES cities(id),
  INDEX idx_search (origin_id, destination_id, depart_at)
);

CREATE TABLE schedules (
  id INT AUTO_INCREMENT PRIMARY KEY,
  company_id INT NOT NULL,
  bus_id INT NOT NULL,
  route_id INT NOT NULL,
  depart_at DATETIME NOT NULL,
  arrive_at DATETIME NOT NULL,
  price DECIMAL(6,2) NOT NULL,
  FOREIGN KEY (company_id) REFERENCES bus_companies(id),
  FOREIGN KEY (bus_id) REFERENCES buses(id),
  FOREIGN KEY (route_id) REFERENCES routes(id)
);

CREATE TABLE bookings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(12) NOT NULL UNIQUE,
  trip_id INT NOT NULL,
  user_id INT NULL,
  passenger_name VARCHAR(100) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  email VARCHAR(120) NULL,
  total_price DECIMAL(8,2) NOT NULL,
  status ENUM('pending','confirmed','cancelled') NOT NULL DEFAULT 'confirmed',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (trip_id) REFERENCES trips(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  booking_id INT NOT NULL,
  amount DECIMAL(8,2) NOT NULL,
  method VARCHAR(40) NOT NULL DEFAULT 'simulated',
  status ENUM('pending','paid','refunded') NOT NULL DEFAULT 'paid',
  paid_at TIMESTAMP NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(id)
);

CREATE TABLE expenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  description VARCHAR(150) NOT NULL,
  category VARCHAR(60) NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  expense_date DATE NOT NULL,
  created_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_expenses_date (expense_date),
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- The UNIQUE key is the seat lock: two people can never hold the same seat on one trip.
CREATE TABLE booking_seats (
  id INT AUTO_INCREMENT PRIMARY KEY,
  booking_id INT NOT NULL,
  trip_id INT NOT NULL,
  seat_no INT NOT NULL,
  UNIQUE KEY uq_trip_seat (trip_id, seat_no),
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);

CREATE TABLE contact_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(120) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
