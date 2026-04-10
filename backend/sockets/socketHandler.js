const Message = require("../models/Message");
const PrivateMessage = require("../models/PrivateMessage");


// track online users (username -> socketId)
const onlineUsers = new Map();

const socketHandler = (io) => {
    io.on('connection', (socket) => {
        
        // accept public key 
        socket.on('join_room', ({username, publicKey}) => {
            socket.username = username 
            onlineUsers.set(username, {id: socket.id, publicKey}); // map user to socket id and public key
            
            // send [{username, publickey}] array to frontend
            const userList = Array.from(onlineUsers.entries()).map(([uname, data]) => ({
                username: uname,
                publicKey: data.publicKey
            }));

            // broadcast updated user list to everyone
            io.emit('user_list', userList);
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
                    msg: data.msg, // it is unreadable now
                    time: data.time
                });
                
                await newPrivateMessage.save();

                // send to receiver if online
                const receiverData = onlineUsers.get(data.receiver);
                if (receiverData && receiverData.id) {
                    io.to(receiverData.id).emit('received_private_msg', newPrivateMessage);
                }

                // send back to sender (so it shows on their screen)
                socket.emit('received_private_msg', newPrivateMessage);

            } catch (err) {
                console.error("Error private message:", err);
            }
        });

        socket.on('disconnect', () => {
            if (socket.username) {
                const currentData = onlineUsers.get(socket.username);
                
                // Only delete the user if the disconnecting socket 
                // is the CURRENT active socket. If it's an old one, ignore it.
                if (currentData && currentData.id === socket.id) {
                    onlineUsers.delete(socket.username);

                    // broadcast
                    const userList = Array.from(onlineUsers.entries()).map(([uname, data]) => ({
                        username: uname,
                        publicKey: data.publicKey
                    }));
                    io.emit('user_list', userList); 
                }
            }
        });
    })
}

module.exports = socketHandler;