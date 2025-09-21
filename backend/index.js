require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const authMiddleware = require('./authMiddleware');
const jwt = require('jsonwebtoken');

const app = express();
app.use(cors());
app.use(express.json());

// MongoDB connection
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/mkl';

async function connectWithRetry(retries = 5, delay = 3000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await mongoose.connect(MONGO_URI, {
        useNewUrlParser: true,
        useUnifiedTopology: true,
      });
      console.log('MongoDB connected');
      // Start server only after DB is connected
      const PORT = process.env.PORT || 5000;
      app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
      });
      return;
    } catch (err) {
      console.error(`MongoDB connection attempt ${attempt} failed:`, err.message);
      if (attempt < retries) {
        console.log(`Retrying in ${delay / 1000} seconds...`);
        await new Promise(res => setTimeout(res, delay));
      } else {
        console.error('Failed to connect to MongoDB after multiple attempts. Exiting.');
        process.exit(1);
      }
    }
  }
}

connectWithRetry();

const contactSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true },
  subject: { type: String, required: true },
  message: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});

const Contact = mongoose.model('Contact', contactSchema);

app.post('/api/contact', async (req, res) => {
  try {
    const { name, email, subject, message } = req.body;
    const contact = new Contact({ name, email, subject, message });
    await contact.save();
    res.status(201).json({ message: 'Contact details saved successfully.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save contact details.' });
  }
});

const User = require('./models/User');
const Product = require('./models/Product');
const Order = require('./models/Order');

// Sign Up
app.post('/api/signup', async (req, res) => {
  try {
    const { firstName, lastName, email, phone, password, address, role } = req.body;
    if (!firstName || !lastName || !email || !phone || !password || !address) {
      return res.status(400).json({ error: 'All fields are required.' });
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return res.status(400).json({ error: 'Invalid email format.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    if (!/^\d{10,}$/.test(phone)) {
      return res.status(400).json({ error: 'Invalid phone number.' });
    }
    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(400).json({ error: 'Email already registered.' });
    }
    // Only allow 'admin' role if explicitly provided and meets your criteria (e.g., secret code)
    let userRole = 'user';
    if (role === 'admin') {
      if (!req.body.adminCode || req.body.adminCode !== process.env.ADMIN_CODE) {
        return res.status(400).json({ error: 'Invalid or missing admin code.' });
      }
      userRole = 'admin';
    }
    const user = new User({ firstName, lastName, email, phone, password, address, role: userRole });
    await user.save();
    res.status(201).json({ message: 'Sign up successful.' });
  } catch (err) {
    res.status(500).json({ error: 'Sign up failed.' });
  }
});

// Login
app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return res.status(400).json({ error: 'Invalid email format.' });
    }
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ error: 'Invalid credentials.' });
    const isMatch = await user.comparePassword(password);
    if (!isMatch) return res.status(400).json({ error: 'Invalid credentials.' });
    // Generate JWT token
    const token = jwt.sign(
      { _id: user._id, role: user.role, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: '2h' }
    );
    // Return user details (excluding password) and token
    const { firstName, lastName, phone, address, role, _id } = user;
    res.json({ message: 'Login successful.', user: { _id, firstName, lastName, email, phone, address, role }, token });
  } catch (err) {
    res.status(500).json({ error: 'Login failed.' });
  }
});

// Add Product (admin only)
app.post('/api/products', authMiddleware('admin'), async (req, res) => {
  try {
    const { name, description, price, quantity, imageUrl, gender, brand, type, sizes, colors } = req.body;
    if (!name || !description || !price || !quantity || !gender || !brand || !type || !sizes || !colors) {
      return res.status(400).json({ error: 'All fields except image are required.' });
    }
    if (typeof price !== 'number' || price <= 0) {
      return res.status(400).json({ error: 'Price must be a positive number.' });
    }
    if (!Number.isInteger(quantity) || quantity < 0) {
      return res.status(400).json({ error: 'Quantity must be a non-negative integer.' });
    }
    if (!Array.isArray(sizes) || sizes.length === 0 || !sizes.every(s => typeof s === 'number')) {
      return res.status(400).json({ error: 'Sizes must be a non-empty array of numbers.' });
    }
    if (!Array.isArray(colors) || colors.length === 0 || !colors.every(c => typeof c === 'string')) {
      return res.status(400).json({ error: 'Colors must be a non-empty array of strings.' });
    }
    const product = new Product({ name, description, price, quantity, imageUrl, gender, brand, type, sizes, colors, createdBy: req.user._id });
    await product.save();
    res.status(201).json({ message: 'Product added successfully.', product });
  } catch (err) {
    res.status(500).json({ error: 'Failed to add product.' });
  }
});

// Get all products (public)
app.get('/api/products', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const search = (req.query.search || '').toString().trim().toLowerCase();
    const gender = (req.query.gender || '').toString().trim();
    const brand = (req.query.brand || '').toString().trim();
    const type = (req.query.type || '').toString().trim();
    const sortParam = (req.query.sort || '').toString(); // price-asc|price-desc|name-asc|name-desc|createdAt

    const filter = {};
    if (gender) filter.gender = gender;
    if (brand) filter.brand = brand;
    if (type) filter.type = type;
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
      ];
    }

    const sort = {};
    if (sortParam === 'price-asc') sort.price = 1;
    else if (sortParam === 'price-desc') sort.price = -1;
    else if (sortParam === 'name-asc') sort.name = 1;
    else if (sortParam === 'name-desc') sort.name = -1;
    else sort.createdAt = -1;

    const total = await Product.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const skip = (page - 1) * limit;
    const products = await Product.find(filter).sort(sort).skip(skip).limit(limit);
    res.json({ products, page, totalPages, total, limit });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch products.' });
  }
});

// Get single product by ID (for stock check)
app.get('/api/products/:id', async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    res.json({ product });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch product.' });
  }
});

// Delete a product (admin only)
app.delete('/api/products/:id', authMiddleware('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    if (String(product.createdBy) !== String(req.user._id)) {
      return res.status(403).json({ error: 'You can only delete products you created.' });
    }
    await product.deleteOne();
    res.json({ message: 'Product deleted successfully.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete product.' });
  }
});

// Place Order
app.post('/api/orders', authMiddleware(), async (req, res) => {
  try {
    const user = req.user;
    const { products, orderId, paymentMode, user: orderUser } = req.body;
    if (!user || !user._id || !products || !Array.isArray(products) || products.length === 0) {
      return res.status(400).json({ error: 'User and products are required.' });
    }
    if (!orderId || !paymentMode || !orderUser || !orderUser.phone || !orderUser.address) {
      return res.status(400).json({ error: 'Order ID, payment mode, phone, and address are required.' });
    }
    // Check availability for each product
    const productUpdates = [];
    for (const item of products) {
      const product = await Product.findById(item.productId);
      if (!product) {
        return res.status(404).json({ error: `Product not found: ${item.productId}` });
      }
      if (product.quantity < item.quantity) {
        return res.status(400).json({ error: `Not enough stock for product: ${product.name}` });
      }
      // Prepare update
      productUpdates.push({ product, quantity: item.quantity });
    }
    // All products available, decrement quantity
    for (const { product, quantity } of productUpdates) {
      product.quantity -= quantity;
      await product.save();
    }
    // Create order
    const order = new Order({
      user: {
        _id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        address: orderUser.address,
        phone: orderUser.phone
      },
      products,
      orderId,
      paymentMode
    });
    await order.save();
    res.status(201).json({ message: 'Order placed successfully.', order });
  } catch (err) {
    res.status(500).json({ error: 'Failed to place order.' });
  }
});

// Get order history for a user
app.get('/api/orders', authMiddleware(), async (req, res) => {
  try {
    const userId = req.user._id;
    if (!userId) {
      return res.status(400).json({ error: 'userId is required.' });
    }
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const total = await Order.countDocuments({ 'user._id': userId });
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const skip = (page - 1) * limit;
    const orders = await Order.find({ 'user._id': userId }).sort({ createdAt: -1 }).skip(skip).limit(limit);
    res.json({ orders, page, totalPages, total, limit });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch orders.' });
  }
});

// Admin: Get all orders
app.get('/api/orders/all', authMiddleware('admin'), async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const search = (req.query.search || '').toString().trim().toLowerCase();
    const sortParam = (req.query.sort || 'date-desc').toString();
    const filter = {};
    if (search) {
      filter.$or = [
        { 'user.firstName': { $regex: search, $options: 'i' } },
        { 'user.lastName': { $regex: search, $options: 'i' } },
        { 'user.email': { $regex: search, $options: 'i' } },
        { orderId: { $regex: search, $options: 'i' } },
        { 'products.name': { $regex: search, $options: 'i' } },
      ];
    }
    // Sorting: status, name, total, date
    const total = await Order.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const skip = (page - 1) * limit;
    let orders;

    if (sortParam === 'status' || sortParam === 'status-total-asc' || sortParam === 'status-total-desc') {
      // placed first (0), cancelled last (1), then by total (optional), then newest first
      const totalExpr = {
        $sum: {
          $map: {
            input: "$products",
            as: "p",
            in: { $multiply: [ { $ifNull: ["$$p.price", 0] }, { $ifNull: ["$$p.quantity", 0] } ] }
          }
        }
      };
      const sortStage = (sortParam === 'status-total-asc')
        ? { statusOrder: 1, total: 1, createdAt: -1 }
        : { statusOrder: 1, total: -1, createdAt: -1 };
      const pipeline = [
        { $match: filter },
        { $addFields: { statusOrder: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] }, total: totalExpr } },
        { $sort: sortStage },
        { $skip: skip },
        { $limit: limit },
        { $project: { statusOrder: 0 } }
      ];
      orders = await Order.aggregate(pipeline);
    } else {
      let sort = {};
      if (sortParam === 'date-asc') sort.createdAt = 1;
      else if (sortParam === 'date-desc') sort.createdAt = -1;
      else if (sortParam === 'name') sort['user.firstName'] = 1;
      // For total, compute after fetching, so we'll sort in memory below

      orders = await Order.find(filter).sort(sort).skip(skip).limit(limit);

      if (sortParam === 'total-asc' || sortParam === 'total-desc') {
        const withTotals = orders.map(o => ({
          ...o.toObject(),
          _total: Array.isArray(o.products) ? o.products.reduce((s, p) => s + (p.price || 0) * (p.quantity || 1), 0) : 0,
        }));
        withTotals.sort((a, b) => sortParam === 'total-asc' ? a._total - b._total : b._total - a._total);
        orders = withTotals;
      }
    }
    res.json({ orders, page, totalPages, total, limit });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch all orders.' });
  }
});

// Cancel an order (owner or admin). Restock items.
app.post('/api/orders/:id/cancel', authMiddleware(), async (req, res) => {
  try {
    const orderId = req.params.id;
    const requester = req.user;
    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    const isOwner = String(order.user._id) === String(requester._id);
    const isAdmin = requester.role === 'admin';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'You do not have permission to cancel this order.' });
    }
    if (order.status === 'cancelled') {
      return res.status(400).json({ error: 'Order is already cancelled.' });
    }
    // Restock products
    for (const item of order.products) {
      const product = await Product.findById(item.productId);
      if (product) {
        product.quantity += item.quantity;
        await product.save();
      }
    }
    order.status = 'cancelled';
    await order.save();
    res.json({ message: 'Order cancelled.', order });
  } catch (err) {
    res.status(500).json({ error: 'Failed to cancel order.' });
  }
});

if (!process.env.JWT_SECRET) {
  console.error('FATAL ERROR: JWT_SECRET is not defined in environment variables.');
  process.exit(1);
} 