const express = require('express')
const mongoose = require('mongoose')
const http = require('http')
const dotenv = require('dotenv')
const cors = require('cors')
const socketIo = require('socket.io')

const authRoutes = require('./routes/auth')

const messageRoutes = require('./routes/message')
const Message = require('./models/Message')
const PrivateMessage = require('./models/PrivateMessage')
const { getPrivateMessages } = require('./controllers/message')
const connectDB = require('./config/db')
const socketHandler = require('./sockets/socketHandler')

dotenv.config();
const app = express();
const server = http.createServer(app);//server listener

const allowedOrigins = [
    'http://localhost:5173',   // local dev frontend
    "http://localhost:5174",
    process.env.CLIENT_URL  // deployed frontend
];

// middleware
// app.use(cors());
app.use(cors({
    origin: allowedOrigins,
    credentials: true
}));

app.use(express.json());

// socket.io setup
const io = socketIo(server, {
    cors: {
        origin: allowedOrigins,
        methods: ["GET", "POST"]
    }
});

// middleware to make io accessible in routes
app.use((req, res, next) => {
    req.io = io;
    next();
});

// db
connectDB();

// routes
app.use('/api/auth', authRoutes);

// message routes
app.use('/api/messages', messageRoutes)



// track online users (username -> socketId)
socketHandler(io);


const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
})


module.exports = app;