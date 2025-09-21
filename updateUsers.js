const mongoose = require('mongoose');
const path = require('path');
const User = require(path.join(__dirname, 'backend', 'models', 'User'));

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/mkl';

async function updateUsers() {
  await mongoose.connect(MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true });

  const updates = {
    firstName: 'Unknown',
    lastName: 'Unknown',
    phone: '0000000000',
    address: 'Unknown',
    role: 'user'
  };

  // Update users missing any of the required fields
  const result = await User.updateMany(
    {
      $or: [
        { firstName: { $exists: false } },
        { lastName: { $exists: false } },
        { phone: { $exists: false } },
        { address: { $exists: false } },
        { role: { $exists: false } }
      ]
    },
    { $set: updates }
  );

  console.log(`Updated ${result.nModified || result.modifiedCount} user(s).`);
  mongoose.disconnect();
}

updateUsers(); 