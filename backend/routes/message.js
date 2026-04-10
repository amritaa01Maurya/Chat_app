const express = require('express');
const router = express.Router();

const {getMessage, deleteMessage, getPrivateMessages} = require('../controllers/message');

// Get all messages
router.get('/', getMessage);

// Delete a message by ID
router.delete('/:id', deleteMessage);

// Get private messages
router.get('/private/:user1/:user2', getPrivateMessages)

module.exports = router;