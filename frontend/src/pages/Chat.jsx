import React, { useState, useEffect, useRef } from "react";
import io from "socket.io-client";
import axios from "axios";
import { decryptMessage, encryptMessage, generateKeyPair } from "../utils/crypto";

let socket;


// retrieves keys from storage so history survives a page refresh
const getStoredKeys = () => {
  const pub = localStorage.getItem("e2ee_pub");
  const sec = localStorage.getItem("e2ee_sec");
  if (pub && sec) return { publicKey: pub, secretKey: sec };
  
  const newKeys = generateKeyPair();
  localStorage.setItem("e2ee_pub", newKeys.publicKey);
  localStorage.setItem("e2ee_sec", newKeys.secretKey);
  return newKeys;
};

function Chat({ username, handleLogout }) {
  const [message, setMessage] = useState("");
  
  const [globalChat, setGlobalChat] = useState([]);
  const [privateChats, setPrivateChats] = useState({}); 
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null); 
  const [myKeys, setMyKeys] = useState(null); 


  const bottomRef = useRef(null);
  const myKeysRef = useRef(null);
  const onlineUsersRef = useRef([]);

  useEffect(() => { 
    myKeysRef.current = myKeys; 
}, [myKeys]);

  useEffect(() => { 
    onlineUsersRef.current = onlineUsers; 
}, [onlineUsers]);


  const API_URL = import.meta.env.VITE_API_URL

  useEffect(() => {
    // generate keys
    const keys = getStoredKeys()
    setMyKeys(keys)

    // save public key to the db so offline users can find it later
    axios.put(`${API_URL}/api/auth/update-key`, {
        username: username,
        publicKey: keys.publicKey
    }).catch(err => console.log("failed to save key to db", err));


    socket = io(API_URL, { 
      transports: ['websocket'] 
    });

    // console.log("🔌 Attempting to connect to server...", API_URL);

    socket.on("connect", () => {
    //   console.log("✅ Connected to server with ID:", socket.id);
        // send public key to server
        socket.emit('join_room', {
            username: username,
            publicKey: keys.publicKey
        })
    });

    // fetch global history from backend
    axios.get(`${API_URL}/api/messages/`)
      .then((res) => {
        setGlobalChat(res.data); // load previous messages
      })
      .catch((err) => console.log("Error loading history:", err));


    // listen for new messages
    socket.on("received_msg", (data) => {
      // console.log("📩 Message received from server:", data);
      setGlobalChat((prev) => [...prev, data]);
    });

    // decrypt msg
    socket.on("received_private_msg", (data) => {
      // determine who the other person is
      const otherUsername = data.sender === username ? data.receiver : data.sender;
      
      const currentUsers = onlineUsersRef.current;
      const currentKeys = myKeysRef.current;

      const otherUser = currentUsers.find(u => {
        const uName = typeof u === 'string' ? u : u.username;
        return uName === otherUsername;
      });

      let displayMsg = data.msg;

      // decrypt using sender's public key
      if (otherUser && currentKeys?.secretKey) {
        try {
          const pubKey = typeof otherUser === 'string' ? null : otherUser.publicKey;
          if (pubKey) {
            displayMsg = decryptMessage(data.msg, currentKeys.secretKey, pubKey);
          }
        } catch (e) {
          displayMsg = "[Error decrypting message]";
        }
      }

        // save msg
        const decryptedData = { ...data, msg: displayMsg };

        setPrivateChats(prev => {
            const existing = prev[otherUsername] || [];
            return { ...prev, [otherUsername]: [...existing, decryptedData] };
        });
    });


    socket.on("message_deleted", (id) => {
    //   console.log("🗑️ Message deleted with ID:", id);
      setGlobalChat((prev)=> prev.filter(msg => msg._id !== id))
    });

    socket.on("user_list", (users) => {
      // remove self from list
      setOnlineUsers(users);
    });

    return () => socket.disconnect();
  }, [username, API_URL]);


  // load private history when selecting a user
  useEffect(() => {
    if (selectedUser) {
        if (!privateChats[selectedUser]) {
            axios.get(`${API_URL}/api/messages/private/${username}/${selectedUser}`)
                .then(async (res) => {
                    // check memory first
                    let pubKey = null;
                    const otherUserObj = onlineUsersRef.current.find(u => (u.username || u) === selectedUser);
                    
                    if (otherUserObj?.publicKey) {
                        pubKey = otherUserObj.publicKey;
                    } else {
                        // user is offline, fetch key from db
                        try {
                            const keyRes = await axios.get(`${API_URL}/api/auth/key/${selectedUser}`);
                            pubKey = keyRes.data.publicKey;
                        } catch (err) {
                            console.log("failed to fetch offline key");
                        }
                    }

                    const decryptedHistory = res.data.map(msgData => {
                        let decryptedText = msgData.msg;

                        if (pubKey && myKeysRef.current?.secretKey) {
                            try { 
                                decryptedText = decryptMessage(msgData.msg, myKeysRef.current.secretKey, pubKey); 
                            } catch(e) {
                                decryptedText = "🔒 [Decryption failed - Keys changed]";
                            }
                        } else if (!pubKey) {
                            decryptedText = "🔒 [Missing key in DB]";
                        }
                        
                        return { ...msgData, msg: decryptedText };
                    });

                    setPrivateChats(prev => ({ ...prev, [selectedUser]: decryptedHistory }));
                })
                .catch(err => console.log(err));
        }
    }
  }, [selectedUser, username, API_URL]);

  // Auto-scroll logic
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [globalChat, privateChats, selectedUser]);

//   encrypts private msg before broadcasting
  const sendMessage = async () => {
    if (!message.trim()) return
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    if (selectedUser) {
        let receiverPubKey = null;
        const receiver = onlineUsers.find(u => (typeof u === 'string' ? u : u.username) === selectedUser);
        
        // try memory first, then fallback to db if sending to offline user
        if (receiver?.publicKey) {
            receiverPubKey = receiver.publicKey;
        } else {
            try {
                const keyRes = await axios.get(`${API_URL}/api/auth/key/${selectedUser}`);
                receiverPubKey = keyRes.data.publicKey;
            } catch (err) {
                console.log("failed to fetch offline key for sending");
            }
        }

        if (myKeys?.secretKey && receiverPubKey) {
            const encryptedMsg = encryptMessage(message, myKeys.secretKey, receiverPubKey);
            
            // send private message
            socket.emit("send_private_msg", {
                sender: username,
                receiver: selectedUser,
                msg: encryptedMsg,  // send encrypted msg
                time
            });
        }else{
            alert("Cannot encrypt: Receiver public key missing.")
            return;
        }
    } else {
      // send global message
      socket.emit("send_msg", {
        msg: message,
        username: username,
        time
      });
    }
    setMessage("");
  };

  const deleteMessage = async(id) => {
    if(selectedUser) return; // only allow deleting global messages
    try {
      if (confirm("Are you sure you want to delete this message?")) {
        await axios.delete(`${API_URL}/api/messages/${id}`, {
          data: { username } // send username in body for auth
        });
        setGlobalChat((prev) => prev.filter(msg => msg._id !== id));
      }
    } catch (error) {
    //   console.log("Error deleting message:", error);
      alert("Failed to delete message.");
    }
  };

    // get current chat (global or private)
    const currentChat = selectedUser ? (privateChats[selectedUser] || []) : globalChat;
    const visibleUsers = onlineUsers.filter(u => {
        const name = typeof u === 'string' ? u : u.username;
        return name !== username;
    });

    const getUsername = (userObj) => typeof userObj === 'string' ? userObj : userObj.username;

  return (
    <div className="flex flex-col items-center justify-center h-[100dvh] bg-gray-100 md:p-4">
      
      <div className="w-full h-full md:max-w-5xl md:h-[85vh] bg-white md:rounded-lg shadow-xl overflow-hidden flex">
        
        {/* --- LEFT SIDEBAR (Desktop Only) --- */}
        <div className="w-1/3 border-r hidden md:flex flex-col bg-gray-50">
            <div className="p-4 bg-gray-800 text-white font-bold shrink-0">
                Online Users
            </div>
            <div className="flex-1 overflow-y-auto">
                {/* Global Chat Option */}
                <div 
                    onClick={() => setSelectedUser(null)}
                    className={`p-4 cursor-pointer border-b hover:bg-gray-200 transition ${selectedUser === null ? 'bg-blue-100 border-l-4 border-blue-500' : ''}`}
                >
                    <span className="font-bold text-gray-700">🌍 Global Chat</span>
                </div>

                {/* User List */}
                {visibleUsers.length === 0 && <div className="p-4 text-sm text-gray-500 italic">No one else is online.</div>}
                {visibleUsers.map(user => {
                    const uname = getUsername(user);
                    return(
                        <div 
                            key={uname}
                            onClick={() => setSelectedUser(uname)}
                            className={`p-4 cursor-pointer border-b hover:bg-gray-200 transition flex items-center justify-between ${selectedUser === user ? 'bg-blue-100 border-l-4 border-blue-500' : ''}`}
                        >
                            <span className="text-gray-700">{uname}</span>
                            <div className="w-2 h-2 bg-green-500 rounded-full shadow-[0_0_5px_rgba(0,255,0,0.8)]"></div>
                        </div>
                    )
                })}
            </div>
            {/* Desktop Logout (Moved to bottom of sidebar) */}
            <div className="p-4 border-t bg-gray-100 flex flex-col gap-3">
                <div className="text-center text-sm text-gray-600">
                    Me: <span className="font-bold text-gray-900 text-lg block">{username}</span>
                </div>
                <button onClick={handleLogout} className="w-full bg-red-500 hover:bg-red-600 text-white py-2 rounded shadow transition">
                    Logout
                </button>
            </div>
        </div>

        {/* --- RIGHT MAIN CHAT AREA --- */}
        <div className="flex-1 flex flex-col h-full w-full">

            {/* Header */}
            <div className="bg-gray-800 p-4 flex justify-between items-center text-white shrink-0">
                
                {/* Desktop Title */}
                <div className="hidden md:flex items-center space-x-2">
                    <div className={`w-3 h-3 rounded-full animate-pulse ${selectedUser ? 'bg-green-500' : 'bg-blue-400'}`}></div>
                    <span className="font-semibold text-lg">
                        {selectedUser ? `Private: ${selectedUser}` : "🌍 Global Chat"}
                    </span>
                </div>

                {/* Mobile Title & Dropdown (Replaces Sidebar on Mobile) */}
                <div className="flex md:hidden items-center space-x-2 flex-1 mr-2">
                    <select 
                        className="bg-gray-700 text-white text-sm p-2 rounded w-full outline-none border border-gray-600 focus:border-blue-500"
                        value={selectedUser || ""}
                        onChange={(e) => setSelectedUser(e.target.value || null)}
                    >
                        <option value="">🌍 Global Chat</option>
                        {visibleUsers.map(u => {
                            const uname = getUsername(u);
                            return <option key={uname} value={uname}>👤 {uname}</option>
                        })}
                    </select>
                </div>

                {/* Mobile Logout (Icon) */}
                <button onClick={handleLogout} className="md:hidden text-sm bg-red-500 px-3 py-2 rounded hover:bg-red-600 transition">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5.636 5.636a9 9 0 1012.728 0M12 3v9" />              
                    </svg>
                </button>
            </div>

            {/* Mobile User Info Strip */}
            <div className="bg-blue-100 text-blue-800 text-xs text-center py-1 md:hidden border-b border-blue-200">
                Me: <b>{username}</b>
            </div>

            {/* Messages Area */}
            <div className="flex-1 p-4 overflow-y-auto bg-gray-50 space-y-4">
                {currentChat.map((c) => {
                    // Check logic handles both global (username) and private (sender)
                    const senderName = selectedUser ? c.sender : c.username; 
                    const isMe = senderName === username;
                    
                    return (
                        <div key={c._id || c.time} className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}>
                            <div className={`relative group max-w-[85%] px-4 py-2 rounded-lg shadow-sm break-words ${
                                isMe ? "bg-blue-600 text-white rounded-br-none" : "bg-white border text-gray-800 rounded-bl-none"
                            }`}>

                                {!isMe && <span className="block text-xs font-bold text-blue-600 mb-1">{senderName}</span>}
                                <p>{c.msg}</p>

                                {/* Delete Button (Only for Global Chat & Your Msgs) */}
                                {isMe && !selectedUser && (
                                    <button 
                                        onClick={() => deleteMessage(c._id)}
                                        className="absolute -top-2 -left-2 bg-red-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs opacity-100 md:opacity-0 group-hover:opacity-100 transition-opacity shadow-md"
                                        title="Delete message"
                                    >
                                        ×
                                    </button>
                                )}
                            </div>
                            <span className="text-xs text-gray-400 mt-1 mx-1">{c.time}</span>
                        </div>
                    );
                })}
                <div ref={bottomRef} />
            </div>

            {/* Input Area*/}
            <div className="p-4 bg-white border-t shrink-0">
                <div className="flex space-x-2">
                    <input
                        type="text"
                        className="flex-1 px-4 py-2 border rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500 bg-gray-50 text-sm md:text-base min-w-0"
                        placeholder={selectedUser ? `Message ${selectedUser}...` : "Type a message..."}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        onKeyPress={(e) => e.key === "Enter" && sendMessage()}
                    />
                    <button onClick={sendMessage} className="px-6 py-2 bg-blue-600 text-white rounded-full hover:bg-blue-600 font-semibold shadow shrink-0">
                        <span className="hidden md:inline">Send</span>
                        <span className="md:hidden">➤</span>
                    </button>
                </div>
            </div>

        </div>
      </div>
    </div>
  );
}

export default Chat;