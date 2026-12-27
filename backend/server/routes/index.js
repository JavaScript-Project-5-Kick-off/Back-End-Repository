const express = require('express');
const authRoutes = require('./auth');
const busRoutes = require('./buses');
const routeRoutes = require('./routes');
const scheduleRoutes = require('./schedules');
const tripRoutes = require('./trips');
const bookingRoutes = require('./bookings');
const companyRoutes = require('./company');
const paymentRoutes = require('./payments');
const contactRoutes = require('./contact');
const adminRoutes = require('./admin/index');

const router = express.Router();

router.use('/auth', authRoutes);
router.use(busRoutes);
router.use(routeRoutes);
router.use(scheduleRoutes);
router.use(tripRoutes);
router.use(bookingRoutes);
router.use(companyRoutes);
router.use(paymentRoutes);
router.use(contactRoutes);
router.use('/admin', adminRoutes);

module.exports = router;
