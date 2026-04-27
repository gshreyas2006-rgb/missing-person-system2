const mongoose = require('mongoose');

const reportSchema = new mongoose.Schema({
  name: { type: String, required: true },
  age: { type: Number, required: true },
  location: { type: String, required: true },
  aadhaar: { type: String, required: true },
  firNumber: { type: String, required: true }, // Anti-fake tracking
  type: { type: String, required: true, enum: ['Missing', 'Wanted'] },
  image: { type: String, required: true }, // Base64 image
  status: { type: String, default: 'Pending', enum: ['Pending', 'Approved', 'Rejected', 'Found'] },
  reporterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // Who submitted it
  finderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Who found them
  proofImage: { type: String }, // Base64 image
  proofText: { type: String }
}, { timestamps: true });

module.exports = mongoose.model('Report', reportSchema);
