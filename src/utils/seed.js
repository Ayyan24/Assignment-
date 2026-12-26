require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Rider = require('../models/Rider');
const Shipment = require('../models/Shipment');
const { calculateShipmentPrice } = require('./priceCalculator');
const { generateDeliveryOtp } = require('./otp');

const DEMO_ADMIN = {
  name: process.env.SEED_ADMIN_NAME || 'SwiftRoute Admin',
  email: process.env.SEED_ADMIN_EMAIL || 'admin@swiftroute.io',
  password: process.env.SEED_ADMIN_PASSWORD || 'Admin@1234',
  phone: process.env.SEED_ADMIN_PHONE || '+92-300-1112233',
  role: 'admin',
};

const DEMO_CUSTOMER = {
  name: process.env.SEED_CUSTOMER_NAME || 'Ayesha Khan',
  email: process.env.SEED_CUSTOMER_EMAIL || 'customer@swiftroute.io',
  password: process.env.SEED_CUSTOMER_PASSWORD || 'Customer@1234',
  phone: process.env.SEED_CUSTOMER_PHONE || '+92-321-4445566',
  role: 'customer',
};

const seedData = async () => {
  await connectDB();

  console.log('Seeding SwiftRoute demo database...');

  // 1. Ensure demo users exist (upsert-safe)
  let admin = await User.findOne({ email: DEMO_ADMIN.email });
  if (!admin) {
    admin = await User.create(DEMO_ADMIN);
    console.log(`Created Admin: ${admin.email}`);
  } else {
    console.log(`Admin already exists: ${admin.email}`);
  }

  let customer = await User.findOne({ email: DEMO_CUSTOMER.email });
  if (!customer) {
    customer = await User.create(DEMO_CUSTOMER);
    console.log(`Created Customer: ${customer.email}`);
  } else {
    console.log(`Customer already exists: ${customer.email}`);
  }

  // 2. Seed riders (idempotent by phone)
  const riderSeeds = [
    {
      name: 'Bilal Ahmed',
      phone: '+92-333-1000001',
      vehicleType: 'Bike',
      vehicleNumber: 'KHI-4821',
      city: 'Karachi',
      status: 'On Delivery',
      activeShipmentsCount: 1,
      totalDelivered: 42,
    },
    {
      name: 'Usman Tariq',
      phone: '+92-333-1000002',
      vehicleType: 'Van',
      vehicleNumber: 'LHR-9045',
      city: 'Lahore',
      status: 'Available',
      activeShipmentsCount: 0,
      totalDelivered: 67,
    },
    {
      name: 'Kamran Siddiqui',
      phone: '+92-333-1000003',
      vehicleType: 'Bike',
      vehicleNumber: 'ISB-2219',
      city: 'Islamabad',
      status: 'On Delivery',
      activeShipmentsCount: 1,
      totalDelivered: 29,
    },
  ];

  const riders = [];
  for (const data of riderSeeds) {
    let rider = await Rider.findOne({ phone: data.phone });
    if (!rider) {
      rider = await Rider.create(data);
      console.log(`Created Rider: ${rider.name} (${rider.city})`);
    }
    riders.push(rider);
  }

  const [karachiRider, lahoreRider, islamabadRider] = riders;

  // 3. Seed realistic shipments covering all statuses & COD lifecycle
  const now = Date.now();
  const hoursAgo = (h) => new Date(now - h * 60 * 60 * 1000);
  const { codeHash: demoOtpHash, expiresAt: demoOtpExpires } = generateDeliveryOtp();

  const shipmentSeeds = [
    {
      trackingId: 'TRK-100101',
      sender: { name: 'Ayesha Khan', phone: '+92-321-4445566', city: 'Karachi', address: 'Plot 14-C, Clifton Block 5' },
      receiver: { name: 'Hamza Raza', phone: '+92-301-8899001', city: 'Lahore', address: '42 Main Boulevard, Gulberg III' },
      packageDetails: { category: 'Electronics', weightKg: 2.4, deliveryType: 'Express' },
      cod: { enabled: true, amount: 18500, settlementStatus: 'Settled', collectedAt: hoursAgo(20), settledAt: hoursAgo(4), settlementReference: 'STL-2026-0091' },
      status: 'Delivered',
      assignedRider: lahoreRider._id,
      deliveryOtp: { verified: true, verifiedAt: hoursAgo(20), attempts: 1 },
      history: [
        { status: 'Pending', note: 'Booking confirmed', location: 'Karachi', updatedBy: customer._id, timestamp: hoursAgo(72) },
        { status: 'Picked Up', note: 'Collected from sender doorstep', location: 'Karachi', updatedBy: admin._id, timestamp: hoursAgo(64) },
        { status: 'In Transit', note: 'Dispatched via overnight air cargo', location: 'Karachi Hub', updatedBy: admin._id, timestamp: hoursAgo(48) },
        { status: 'Out for Delivery', note: 'Assigned to rider Usman Tariq for final delivery', location: 'Lahore Hub', updatedBy: admin._id, timestamp: hoursAgo(24) },
        { status: 'Delivered', note: 'Delivered — Proof of Delivery verified via recipient OTP', location: 'Lahore', updatedBy: admin._id, timestamp: hoursAgo(20) },
      ],
    },
    {
      trackingId: 'TRK-100102',
      sender: { name: 'Ayesha Khan', phone: '+92-321-4445566', city: 'Karachi', address: 'Plot 14-C, Clifton Block 5' },
      receiver: { name: 'Sana Malik', phone: '+92-345-2233445', city: 'Islamabad', address: 'House 8, Street 12, F-8/2' },
      packageDetails: { category: 'Apparel', weightKg: 1.5, deliveryType: 'Standard' },
      cod: { enabled: true, amount: 6500, settlementStatus: 'Collected', collectedAt: hoursAgo(10) },
      status: 'Delivered',
      assignedRider: islamabadRider._id,
      deliveryOtp: { verified: true, verifiedAt: hoursAgo(10), attempts: 1 },
      history: [
        { status: 'Pending', note: 'Booking confirmed', location: 'Karachi', updatedBy: customer._id, timestamp: hoursAgo(96) },
        { status: 'Picked Up', note: 'Parcel picked up from Clifton branch', location: 'Karachi', updatedBy: admin._id, timestamp: hoursAgo(86) },
        { status: 'In Transit', note: 'Arrived at Islamabad regional sorting hub', location: 'Islamabad Hub', updatedBy: admin._id, timestamp: hoursAgo(30) },
        { status: 'Out for Delivery', note: 'Dispatched with rider Kamran Siddiqui', location: 'Islamabad', updatedBy: admin._id, timestamp: hoursAgo(14) },
        { status: 'Delivered', note: 'Cash collected (PKR 6500) and signed by recipient', location: 'Islamabad', updatedBy: admin._id, timestamp: hoursAgo(10) },
      ],
    },
    {
      trackingId: 'TRK-100103',
      sender: { name: 'Ayesha Khan', phone: '+92-321-4445566', city: 'Karachi', address: 'Plot 14-C, Clifton Block 5' },
      receiver: { name: 'Omar Farooq', phone: '+92-322-6677889', city: 'Karachi', address: 'Suite 302, Tariq Road Commercial' },
      packageDetails: { category: 'Documents', weightKg: 0.5, deliveryType: 'Express' },
      cod: { enabled: false, amount: 0, settlementStatus: 'N/A' },
      status: 'Out for Delivery',
      assignedRider: karachiRider._id,
      deliveryOtp: { codeHash: demoOtpHash, expiresAt: demoOtpExpires, verified: false, attempts: 0 },
      history: [
        { status: 'Pending', note: 'Booking confirmed', location: 'Karachi', updatedBy: customer._id, timestamp: hoursAgo(12) },
        { status: 'Picked Up', note: 'Picked up by courier Bilal Ahmed', location: 'Karachi', updatedBy: admin._id, timestamp: hoursAgo(6) },
        { status: 'Out for Delivery', note: 'En route to Tariq Road destination', location: 'Karachi', updatedBy: admin._id, timestamp: hoursAgo(2) },
      ],
    },
    {
      trackingId: 'TRK-100104',
      sender: { name: 'Ayesha Khan', phone: '+92-321-4445566', city: 'Karachi', address: 'Plot 14-C, Clifton Block 5' },
      receiver: { name: 'Zainab Noor', phone: '+92-312-9988776', city: 'Rawalpindi', address: 'Flat 4, Satellite Town Block B' },
      packageDetails: { category: 'Cosmetics', weightKg: 3.2, deliveryType: 'Standard' },
      cod: { enabled: true, amount: 4200, settlementStatus: 'Pending Collection' },
      status: 'In Transit',
      assignedRider: islamabadRider._id,
      history: [
        { status: 'Pending', note: 'Booking confirmed', location: 'Karachi', updatedBy: customer._id, timestamp: hoursAgo(40) },
        { status: 'Picked Up', note: 'Scanned into Karachi origin facility', location: 'Karachi', updatedBy: admin._id, timestamp: hoursAgo(32) },
        { status: 'In Transit', note: 'Departed Lahore transit hub toward Rawalpindi', location: 'Lahore Hub', updatedBy: admin._id, timestamp: hoursAgo(8) },
      ],
    },
    {
      trackingId: 'TRK-100105',
      sender: { name: 'Ayesha Khan', phone: '+92-321-4445566', city: 'Karachi', address: 'Plot 14-C, Clifton Block 5' },
      receiver: { name: 'Ali Hassan', phone: '+92-300-5566778', city: 'Multan', address: 'House 21, Model Town Phase 2' },
      packageDetails: { category: 'Books', weightKg: 4.0, deliveryType: 'Standard' },
      cod: { enabled: false, amount: 0, settlementStatus: 'N/A' },
      status: 'Pending',
      history: [
        { status: 'Pending', note: 'Booking confirmed', location: 'Karachi', updatedBy: customer._id, timestamp: hoursAgo(3) },
      ],
    },
    {
      trackingId: 'TRK-100106',
      sender: { name: 'Ayesha Khan', phone: '+92-321-4445566', city: 'Karachi', address: 'Plot 14-C, Clifton Block 5' },
      receiver: { name: 'Daniyal Shah', phone: '+92-331-4455667', city: 'Lahore', address: '91-A DHA Phase 5' },
      packageDetails: { category: 'Accessories', weightKg: 1.0, deliveryType: 'Express' },
      cod: { enabled: false, amount: 0, settlementStatus: 'N/A' },
      status: 'Cancelled',
      history: [
        { status: 'Pending', note: 'Booking confirmed', location: 'Karachi', updatedBy: customer._id, timestamp: hoursAgo(50) },
        { status: 'Cancelled', note: 'Duplicate order cancelled by customer', location: 'Karachi', updatedBy: customer._id, timestamp: hoursAgo(47) },
      ],
    },
  ];

  for (const item of shipmentSeeds) {
    const exists = await Shipment.findOne({ trackingId: item.trackingId });
    if (exists) continue;

    const { price, estimatedDelivery, pricingBreakdown } = calculateShipmentPrice({
      weightKg: item.packageDetails.weightKg,
      deliveryType: item.packageDetails.deliveryType,
      senderCity: item.sender.city,
      receiverCity: item.receiver.city,
      codEnabled: item.cod.enabled,
      codAmount: item.cod.amount,
    });

    await Shipment.create({
      ...item,
      user: customer._id,
      price,
      pricingBreakdown,
      estimatedDelivery,
      cod: {
        ...item.cod,
        fee: pricingBreakdown.codFee,
      },
    });
    console.log(`Created Shipment: ${item.trackingId} (${item.status})`);
  }

  console.log('\nSeed complete!');
  console.log('--- Demo Credentials ---');
  console.log(`Admin    : ${DEMO_ADMIN.email} / ${DEMO_ADMIN.password}`);
  console.log(`Customer : ${DEMO_CUSTOMER.email} / ${DEMO_CUSTOMER.password}`);
  console.log('Sample public tracking IDs: TRK-100101, TRK-100102, TRK-100103, TRK-100104, TRK-100105, TRK-100106');
};

seedData()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.connection.close();
  });
