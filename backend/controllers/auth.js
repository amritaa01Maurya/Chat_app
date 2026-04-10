const User = require('../models/User');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// 1. REGISTER LOGIC
const signup = async (req, res) => {
  try {
    const { username, email, password } = req.body;

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ msg: "User already exists" });
    }

    // Hash the password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create new user
    const newUser = new User({
      username,
      email,
      password: hashedPassword
    });

    const savedUser = await newUser.save();
    res.status(201).json({ msg: "User created successfully!", user: savedUser._id });

  } catch (err) {
    console.log("wrong");
    res.status(500).json({ error: err.message });
  }
};

// 2. LOGIN LOGIC
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate inputs
    if (!email || !password) {
      return res.status(400).json({ msg: "Please enter all fields" });
    }

    // Check if user exists
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ msg: "User does not exist" });
    }

    // Validate password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ msg: "Invalid credentials" });
    }

    // Create JWT Token
    // where jwt token is store => local storage in frontend, and in backend we will verify the token for protected routes
    const token = jwt.sign(
      { 
        id: user._id 
      }, 
      process.env.JWT_SECRET, 
      { 
        expiresIn: '1h' 
      }
    );

    res.json({
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email
      }
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};


// saves the public key to the db
const updatePublicKey = async (req, res) => {
    try {
        const { username, publicKey } = req.body;
        // assumes you have a User model imported
        await User.findOneAndUpdate({ username }, { publicKey });
        res.json({ msg: "key updated" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// fetches public key for offline users
const getPublicKey = async (req, res) => {
    try {
        const user = await User.findOne({ username: req.params.username });
        res.json({ publicKey: user ? user.publicKey : null });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};
module.exports = { signup, login, updatePublicKey, getPublicKey}