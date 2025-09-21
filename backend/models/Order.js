const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
  user: {
    _id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    firstName: String,
    lastName: String,
    email: String,
    address: String,
    phone: String // Add phone to user subdocument
  },
  products: [
    {
      productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
      name: String,
      quantity: { type: Number, required: true },
      price: Number,
    }
  ],
  status: { type: String, enum: ['placed', 'cancelled'], default: 'placed' },
  paymentMode: { type: String }, // Add paymentMode field
  orderId: { type: String }, // Add orderId field if not present
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Order', orderSchema); 