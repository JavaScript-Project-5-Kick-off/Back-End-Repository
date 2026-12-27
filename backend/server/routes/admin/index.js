const express = require('express');
const { auth, requireRole } = require('../../middleware/auth');
const bookingsRoutes = require('./bookings');
const companiesRoutes = require('./companies');
const financeRoutes = require('./finance');
const reportsRoutes = require('./reports');
const usersRoutes = require('./users');

const router = express.Router();

router.use(auth, requireRole('admin'));
router.use(bookingsRoutes);
router.use(companiesRoutes);
router.use(financeRoutes);
router.use(reportsRoutes);
router.use(usersRoutes);

module.exports = router;
