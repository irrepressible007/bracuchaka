// api/routes/admin.js
const express = require('express');
const bcrypt = require('bcryptjs');
const Complaint = require('../models/Complaint');
const EmergencyAlert = require('../models/EmergencyAlert');
const RideRequest = require('../models/RideRequest');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const { auth, authorize } = require('../middleware/auth');
const { HttpError } = require('../middleware/errors');
const { validate, text, password, idParams, z } = require('../middleware/validate');
const closeActivity = require('../utils/closeActivity');
const realtime = require('../realtime');

const router = express.Router();

// Every route in this file is for admins only.
router.use(auth, authorize(['ADMIN']));

const byId = validate({ params: idParams('id') });
const byVehicle = validate({ params: idParams('vehicleId') });
const LIVE = { status: { $in: ['accepted', 'in_progress'] } };

// --- Overview ---
router.get('/stats', async (req, res) => {
  const [totalUsers, activeRides, pendingVehicles, pendingComplaints, activeEmergencies] = await Promise.all([
    User.countDocuments(),
    RideRequest.countDocuments(LIVE),
    Vehicle.countDocuments({ isVerified: false }),
    Complaint.countDocuments({ status: 'pending' }),
    EmergencyAlert.countDocuments({ status: 'ACTIVE' }),
  ]);
  res.json({ totalUsers, activeRides, pendingVehicles, pendingComplaints, activeEmergencies });
});

router.get('/live-rides', async (req, res) => {
  const rides = await RideRequest.find(LIVE)
    .populate('driver', 'name email phone')
    .populate('requester', 'name email phone')
    .populate('vehicle', 'bikeName registrationNumber')
    .sort({ updatedAt: -1 })
    .limit(200);
  res.json(rides);
});

// --- Emergencies ---
router.get('/emergencies', async (req, res) => {
  const alerts = await EmergencyAlert.find()
    .populate('user', 'name email phone')
    .populate('resolvedBy', 'name')
    .populate({
      path: 'ride',
      select: 'startLocation destination requester driver vehicle status',
      populate: [
        { path: 'requester', select: 'name phone' },
        { path: 'driver', select: 'name phone' },
        { path: 'vehicle', select: 'bikeName color registrationNumber' },
      ],
    })
    .sort({ status: 1, createdAt: -1 }) // ACTIVE sorts before RESOLVED
    .limit(200);
  res.json(alerts);
});

router.put('/emergencies/:id/resolve', byId, async (req, res) => {
  const alert = await EmergencyAlert.findByIdAndUpdate(
    req.valid.params.id,
    { $set: { status: 'RESOLVED', resolvedBy: req.user.id } },
    { returnDocument: 'after' }
  );
  if (!alert) throw new HttpError(404, 'Alert not found');
  res.json(alert);
});

// --- Vehicles ---
router.get('/pending-vehicles', async (req, res) => {
  res.json(await Vehicle.find({ isVerified: false }).populate('owner', 'name email phone').sort({ createdAt: 1 }));
});

router.put('/approve-vehicle/:vehicleId', byVehicle, async (req, res) => {
  const vehicle = await Vehicle.findById(req.valid.params.vehicleId);
  if (!vehicle) throw new HttpError(404, 'Vehicle not found');

  // Owner first: a vehicle must never end up approved for a missing account.
  const owner = await User.findByIdAndUpdate(vehicle.owner, { $set: { isRider: true } });
  if (!owner) throw new HttpError(404, 'The owner of this vehicle no longer exists');
  vehicle.isVerified = true;
  await vehicle.save();

  realtime.addDriver(owner.id);
  realtime.toUsers([owner.id], 'account_changed');
  res.json({ message: 'Vehicle approved. The owner can now drive.', vehicle });
});

router.put('/reject-vehicle/:vehicleId', byVehicle, async (req, res) => {
  const vehicle = await Vehicle.findOneAndDelete({ _id: req.valid.params.vehicleId, isVerified: false });
  if (!vehicle) throw new HttpError(404, 'No pending application found');
  realtime.toUsers([vehicle.owner], 'account_changed');
  res.json({ message: 'Vehicle application rejected and removed.' });
});

// --- Users ---
router.get('/users', async (req, res) => {
  res.json(
    await User.find()
      .select('name email phone role isRider isBlocked profilePhotoUrl createdAt')
      .sort({ createdAt: -1 })
  );
});

const notMyself = (req, res, next) =>
  req.valid.params.id === req.user.id
    ? next(new HttpError(400, 'You cannot do this to your own account.'))
    : next();

router.put('/users/:id/block', byId, notMyself, async (req, res) => {
  const user = await User.findById(req.valid.params.id).select('name isBlocked');
  if (!user) throw new HttpError(404, 'User not found');
  user.isBlocked = !user.isBlocked;
  await user.save();
  if (user.isBlocked) {
    await closeActivity(user.id);
    realtime.disconnectUser(user.id);
  }
  res.json({ message: `User ${user.isBlocked ? 'blocked' : 'unblocked'}`, user });
});

router.delete('/users/:id', byId, notMyself, async (req, res) => {
  const user = await User.findByIdAndDelete(req.valid.params.id);
  if (!user) throw new HttpError(404, 'User not found');
  await closeActivity(user.id);
  await Vehicle.deleteMany({ owner: user._id });
  await User.updateMany({ blockedUsers: user._id }, { $pull: { blockedUsers: user._id } });
  realtime.disconnectUser(user.id);
  res.json({ message: 'User deleted' });
});

router.post(
  '/create-admin',
  validate({
    body: z.object({
      name: text('Name', 80, 2),
      username: text('Username', 100, 3).toLowerCase().regex(/^\S+$/, 'Username cannot contain spaces'),
      password: password(12),
    }),
  }),
  async (req, res) => {
    const { name, username } = req.valid.body;
    if (await User.exists({ email: username })) throw new HttpError(400, 'Admin username already exists');
    const user = await User.create({
      name,
      email: username, // the username is stored in the email field
      password: await bcrypt.hash(req.valid.body.password, 12),
      role: 'ADMIN',
    });
    console.log(`Admin ${req.user.id} created admin ${user.id}`);
    res.status(201).json({ message: 'New Admin created successfully', user: { id: user.id, name, username } });
  }
);

// --- Support tickets ---
router.get('/complaints', async (req, res) => {
  const complaints = await Complaint.find()
    .populate('submittedBy', 'name email')
    .populate('reportedUser', 'name email')
    .sort({ createdAt: -1 })
    .limit(300);
  res.json(complaints);
});

router.put('/complaints/:id/resolve', byId, async (req, res) => {
  const complaint = await Complaint.findByIdAndUpdate(
    req.valid.params.id,
    { $set: { status: 'resolved' } },
    { returnDocument: 'after' }
  );
  if (!complaint) throw new HttpError(404, 'Ticket not found');
  res.json(complaint);
});

module.exports = router;
