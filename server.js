const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');

// Set up Nodemailer test account (Ethereal)
let transporter;
nodemailer.createTestAccount().then(account => {
  transporter = nodemailer.createTransport({
    host: account.smtp.host,
    port: account.smtp.port,
    secure: account.smtp.secure,
    auth: {
      user: account.user,
      pass: account.pass
    }
  });
  console.log('Ethereal Email transporter created for testing. Emails will generate preview links.');
}).catch(console.error);

const Report = require('./models/Report');
const User = require('./models/User');
const Admin = require('./models/Admin');
const { verifyToken, verifyAdmin, JWT_SECRET } = require('./middleware/auth');

const app = express();

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Serve static files from 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

// Database Connection & Default Admin Setup
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/missingSystem';

mongoose.connect(MONGODB_URI)
  .then(async () => {
    console.log('Connected to MongoDB database');
    // Create default admin if not exists
    const adminExists = await Admin.findOne({ username: 'admin' });
    if (!adminExists) {
      const hashedPassword = await bcrypt.hash('admin123', 10);
      await Admin.create({ username: 'admin', password: hashedPassword });
      console.log('Default admin created: admin / admin123');
    }
  })
  .catch(err => console.error('Could not connect to MongoDB:', err));

// --- AUTHENTICATION ROUTES ---

// 1. User Registration
app.post('/auth/register', async (req, res) => {
  try {
    const { name, email, password, phone, address, aadhaar, dob } = req.body;
    const existingUser = await User.findOne({ email });
    if (existingUser) return res.status(400).json({ message: 'User already exists' });

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = new User({ 
      name, email, password: hashedPassword, phone, address, aadhaar, dob 
    });
    await user.save();
    res.status(201).json({ message: 'User registered successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// 2. User Login (Step 1: Verify Password & Generate OTP)
app.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: 'Invalid credentials' });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ message: 'Invalid credentials' });

    // Generate simulated 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpires = Date.now() + 10 * 60 * 1000; // 10 minutes expiry
    
    await User.updateOne({ _id: user._id }, { otp, otpExpires });

    console.log(`\n=== OTP for ${user.email}: ${otp} ===\n`); // Print in console for testing

    if (transporter) {
      const info = await transporter.sendMail({
        from: '"Missing Person System" <noreply@mps.com>',
        to: user.email,
        subject: "Your Login OTP",
        text: `Your OTP is: ${otp}. It expires in 10 minutes.`,
        html: `<h3>Your OTP is: <span style="color: blue;">${otp}</span></h3><p>It expires in 10 minutes.</p>`
      });
      
      const previewUrl = nodemailer.getTestMessageUrl(info);
      console.log(`=== View Email Preview: ${previewUrl} ===\n`);
      return res.json({ message: 'OTP sent to your email.', email, previewUrl });
    }

    res.json({ message: 'OTP generated. Please check the server console for the OTP.', email });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// 3. User OTP Verification (Step 2: Generate JWT)
app.post('/auth/verify', async (req, res) => {
  try {
    const { email, otp } = req.body;
    const user = await User.findOne({ email });
    if (!user || user.otp !== otp || user.otpExpires < Date.now()) {
      return res.status(400).json({ message: 'Invalid or expired OTP' });
    }

    // Clear OTP
    user.otp = undefined;
    user.otpExpires = undefined;
    await user.save();

    const token = jwt.sign({ id: user._id, role: 'user' }, JWT_SECRET, { expiresIn: '1d' });
    res.json({ token, message: 'Login successful' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// 4. Admin Login
app.post('/admin/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const admin = await Admin.findOne({ username });
    if (!admin) return res.status(400).json({ message: 'Invalid credentials' });

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) return res.status(400).json({ message: 'Invalid credentials' });

    const token = jwt.sign({ id: admin._id, role: 'admin' }, JWT_SECRET, { expiresIn: '1d' });
    res.json({ token, message: 'Admin login successful' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});


// --- SECURE REPORT ROUTES ---

// GET /reports → get all reports (Protected for both users and admins)
app.get('/reports', verifyToken, async (req, res) => {
  try {
    const reports = await Report.find()
      .populate('reporterId', 'name phone aadhaar')
      .populate('finderId', 'name phone')
      .sort({ createdAt: -1 });
    res.json(reports);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /reports → save report (Users only)
app.post('/reports', verifyToken, async (req, res) => {
  try {
    const newReport = new Report({
      name: req.body.name,
      age: req.body.age,
      location: req.body.location,
      aadhaar: req.body.aadhaar,
      firNumber: req.body.firNumber,
      type: req.body.type,
      image: req.body.image, // Base64 expected
      status: 'Pending',
      reporterId: req.user.id
    });

    const savedReport = await newReport.save();
    res.status(201).json(savedReport);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// PUT /reports/:id → update status OR add proof
app.put('/reports/:id', verifyToken, async (req, res) => {
  try {
    const updates = {};
    
    // Only admins can approve or reject
    if (req.body.status === 'Approved' || req.body.status === 'Rejected') {
      if (req.user.role !== 'admin') return res.status(403).json({ message: 'Only admins can approve or reject reports' });
      updates.status = req.body.status;
    }

    // Users can mark as found and upload proof
    if (req.body.status === 'Found') {
      updates.status = req.body.status;
      updates.finderId = req.user.id;
      if (req.body.proofImage) updates.proofImage = req.body.proofImage;
      if (req.body.proofText) updates.proofText = req.body.proofText;
    }

    const updatedReport = await Report.findByIdAndUpdate(req.params.id, updates, { new: true });
    
    if (!updatedReport) {
      return res.status(404).json({ message: 'Report not found' });
    }

    res.json(updatedReport);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// GET /clear → delete all reports (Admins only)
app.get('/clear', verifyAdmin, async (req, res) => {
  try {
    await Report.deleteMany({});
    res.json({ message: 'All reports deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
