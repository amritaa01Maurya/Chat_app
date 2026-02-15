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

dotenv.config();
const app = express();
const server = http.createServer(app);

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
mongoose.connect(process.env.MONGO_URI)
    .then(() => console.log("MongoDB Connected"))
    .catch(err => console.log(err));

// routes
app.use('/api/auth', authRoutes);

// message routes
app.use('/api/messages', messageRoutes)

// to get private history between two users
app.get('/api/private-messages/:user1/:user2', async (req, res) => {
    try {
        const { user1, user2 } = req.params;
        const messages = await PrivateMessage.find({
            $or: [
                { sender: user1, receiver: user2 },
                { sender: user2, receiver: user1 }
            ]
        }).sort({ createdAt: 1 });
        res.json(messages);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
  
// track online users (username -> socketId)
const onlineUsers = new Map();

io.on('connection', (socket) => {
    
    socket.on('join_room', (username) => {
        socket.username = username 
        onlineUsers.set(username, socket.id); // map user to socket id
        
        // broadcast updated user list to everyone
        io.emit('user_list', Array.from(onlineUsers.keys()));
        console.log(`${username} joined the chat`)
    })

    // handle public messages
    socket.on('send_msg', async (data) => {
        try {
            const newMessage = new Message({
                username: data.username,
                msg: data.msg,
                time: data.time
            });
            const savedMessage = await newMessage.save();
            io.emit('received_msg', savedMessage) 
        } catch (err) {
            console.error("Error saving message:", err);
        }
    })

    // handle private messages
    socket.on('send_private_msg', async (data) => {
        try {
            const newPrivateMessage = new PrivateMessage({
                sender: data.sender,
                receiver: data.receiver,
                msg: data.msg,
                time: data.time
            });
            
            await newPrivateMessage.save();

            // send to receiver if online
            const receiverSocketId = onlineUsers.get(data.receiver);
            if (receiverSocketId) {
                io.to(receiverSocketId).emit('received_private_msg', newPrivateMessage);
            }

            // send back to sender (so it shows on their screen)
            socket.emit('received_private_msg', newPrivateMessage);

        } catch (err) {
            console.error("Error private message:", err);
        }
    });

    socket.on('disconnect', () => {
        if (socket.username) {
            const currentSocketId = onlineUsers.get(socket.username);
            
            // CRITICAL FIX: Only delete the user if the disconnecting socket 
            // is the CURRENT active socket. If it's an old one, ignore it.
            if (currentSocketId === socket.id) {
                onlineUsers.delete(socket.username);
                io.emit('user_list', Array.from(onlineUsers.keys())); 
            }
        }
    });
})


const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
})
