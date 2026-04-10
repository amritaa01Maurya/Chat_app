const express = require('express');
const { signup, login, updatePublicKey, getPublicKey } = require('../controllers/auth');
const router = express.Router();


router.post('/signup', signup);
router.post('/login', login);

router.put('/update-key', updatePublicKey);
router.get('/key/:username', getPublicKey);

module.exports = router;