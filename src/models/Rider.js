const mongoose = require('mongoose');

const riderSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Rider name is required'],
      trim: true,
      minlength: [2, 'Rider name must be at least 2 characters'],
      maxlength: [80, 'Rider name cannot exceed 80 characters'],
    },
    phone: {
      type: String,
      required: [true, 'Rider phone number is required'],
      unique: true,
      trim: true,
    },
    vehicleType: {
      type: String,
      enum: {
        values: ['Bike', 'Van', 'Truck'],
        message: 'vehicleType must be Bike, Van, or Truck',
      },
      default: 'Bike',
    },
    vehicleNumber: {
      type: String,
      required: [true, 'Vehicle registration number is required'],
      uppercase: true,
      trim: true,
    },
    city: {
      type: String,
      required: [true, 'Rider operating city is required'],
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: ['Available', 'On Delivery', 'Inactive'],
        message: 'Status must be Available, On Delivery, or Inactive',
      },
      default: 'Available',
    },
    activeShipmentsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalDelivered: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

riderSchema.index({ city: 1, status: 1 });

module.exports = mongoose.model('Rider', riderSchema);
