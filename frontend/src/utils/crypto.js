import nacl from 'tweetnacl';
import util from 'tweetnacl-util';

// generate keys for the current user
export const generateKeyPair = () => {
  const keyPair = nacl.box.keyPair();
  return {
    publicKey: util.encodeBase64(keyPair.publicKey),
    secretKey: util.encodeBase64(keyPair.secretKey),
  };
};

// encrypt the msg before sending
export const encryptMessage = (plaintext, mySecretKeyBase64, receiverPublicKeyBase64) => {
  const nonce = nacl.randomBytes(nacl.box.nonceLength);
  const messageUint8 = util.decodeUTF8(plaintext);
  
  const mySecretKey = util.decodeBase64(mySecretKeyBase64);
  const receiverPublicKey = util.decodeBase64(receiverPublicKeyBase64);

  // Lock the box
  const encryptedBox = nacl.box(messageUint8, nonce, receiverPublicKey, mySecretKey);

  // Combine nonce + encrypted message to send over the network
  const fullMessage = new Uint8Array(nonce.length + encryptedBox.length);
  fullMessage.set(nonce);
  fullMessage.set(encryptedBox, nonce.length);

  return util.encodeBase64(fullMessage);
};

// decrypt a message when receiving
export const decryptMessage = (ciphertextBase64, mySecretKeyBase64, senderPublicKeyBase64) => {
  const messageWithNonceAsUint8Array = util.decodeBase64(ciphertextBase64);
  
  const nonce = messageWithNonceAsUint8Array.slice(0, nacl.box.nonceLength);
  const encryptedBox = messageWithNonceAsUint8Array.slice(nacl.box.nonceLength);

  const mySecretKey = util.decodeBase64(mySecretKeyBase64);
  const senderPublicKey = util.decodeBase64(senderPublicKeyBase64);

  // Unlock the box
  const decrypted = nacl.box.open(encryptedBox, nonce, senderPublicKey, mySecretKey);

  if (!decrypted) return "[Encrypted Message - Key Mismatch]";

  return util.encodeUTF8(decrypted);
};