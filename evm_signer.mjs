import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';

export function keccak256(data) {
  if (typeof data === 'string') {
    if (data.startsWith('0x')) {
      data = hexToBytes(data.slice(2));
    } else {
      data = new TextEncoder().encode(data);
    }
  }
  return '0x' + bytesToHex(keccak_256(data));
}

export function privateKeyToAccount(privKeyHex) {
  if (privKeyHex.startsWith('0x')) privKeyHex = privKeyHex.slice(2);
  const privBytes = hexToBytes(privKeyHex);
  const pubBytes = secp256k1.getPublicKey(privBytes, false); // 65 bytes uncompressed
  const pubNoPrefix = pubBytes.slice(1); // 64 bytes
  const hash = keccak_256(pubNoPrefix);
  const address = '0x' + bytesToHex(hash.slice(-20));
  
  return {
    address: toChecksumAddress(address),
    privateKey: '0x' + privKeyHex,
    publicKey: '0x' + bytesToHex(pubBytes),
    signDigest(digestHex) {
      if (digestHex.startsWith('0x')) digestHex = digestHex.slice(2);
      const digestBytes = hexToBytes(digestHex);
      const sigBytes = secp256k1.sign(digestBytes, privBytes, { prehash: false });
      const baseSig = secp256k1.Signature.fromBytes(sigBytes);
      
      const pubHex = Buffer.from(pubBytes).toString('hex');
      let yParity = 0;
      for (let rec = 0; rec < 2; rec++) {
        try {
          const sRec = baseSig.addRecoveryBit(rec);
          if (sRec.recoverPublicKey(digestBytes).toHex(false) === pubHex) {
            yParity = rec;
            break;
          }
        } catch (e) {}
      }

      return {
        r: '0x' + baseSig.r.toString(16).padStart(64, '0'),
        s: '0x' + baseSig.s.toString(16).padStart(64, '0'),
        yParity
      };
    }
  };
}

export function toChecksumAddress(address) {
  address = address.toLowerCase().replace('0x', '');
  const hash = bytesToHex(keccak_256(new TextEncoder().encode(address)));
  let ret = '0x';
  for (let i = 0; i < address.length; i++) {
    if (parseInt(hash[i], 16) >= 8) {
      ret += address[i].toUpperCase();
    } else {
      ret += address[i];
    }
  }
  return ret;
}

// RLP Encoding implementation for Ethereum
export function encodeRLP(item) {
  if (Array.isArray(item)) {
    const encodedChildren = Buffer.concat(item.map(encodeRLP));
    return encodeLength(encodedChildren.length, 0xc0, encodedChildren);
  } else {
    let buf;
    if (typeof item === 'number' || typeof item === 'bigint') {
      if (item === 0 || item === 0n) {
        return Buffer.from([0x80]);
      }
      let hex = item.toString(16);
      if (hex.length % 2 !== 0) hex = '0' + hex;
      buf = Buffer.from(hex, 'hex');
    } else if (typeof item === 'string') {
      if (item.startsWith('0x')) {
        const hex = item.slice(2);
        buf = hex.length === 0 ? Buffer.alloc(0) : Buffer.from(hex.length % 2 === 0 ? hex : '0' + hex, 'hex');
      } else {
        buf = Buffer.from(item, 'utf8');
      }
    } else if (Buffer.isBuffer(item) || item instanceof Uint8Array) {
      buf = Buffer.from(item);
    } else {
      throw new Error(`Unsupported RLP item: ${typeof item}`);
    }

    if (buf.length === 1 && buf[0] < 0x80) {
      return buf;
    }
    return encodeLength(buf.length, 0x80, buf);
  }
}

function encodeLength(len, offset, data) {
  if (len < 56) {
    return Buffer.concat([Buffer.from([offset + len]), data]);
  }
  let hexLen = len.toString(16);
  if (hexLen.length % 2 !== 0) hexLen = '0' + hexLen;
  const lenBuf = Buffer.from(hexLen, 'hex');
  return Buffer.concat([Buffer.from([offset + 55 + lenBuf.length]), lenBuf, data]);
}

// EIP-1559 Transaction Serialization & Signing
// TransactionType: 0x02
// Payload: rlp([chain_id, nonce, max_priority_fee_per_gas, max_fee_per_gas, gas_limit, destination, amount, data, access_list])
export function formatEIP1559Tx(tx, account) {
  const chainId = BigInt(tx.chainId || 84532n);
  const nonce = BigInt(tx.nonce || 0n);
  const maxPriorityFeePerGas = BigInt(tx.maxPriorityFeePerGas || 1000000n);
  const maxFeePerGas = BigInt(tx.maxFeePerGas || 1500000n);
  const gasLimit = BigInt(tx.gasLimit || 21000n);
  const to = tx.to ? tx.to : '0x';
  const value = BigInt(tx.value || 0n);
  const data = tx.data ? tx.data : '0x';
  const accessList = tx.accessList || [];

  const rawFields = [
    chainId === 0n ? '0x' : '0x' + chainId.toString(16),
    nonce === 0n ? '0x' : '0x' + nonce.toString(16),
    maxPriorityFeePerGas === 0n ? '0x' : '0x' + maxPriorityFeePerGas.toString(16),
    maxFeePerGas === 0n ? '0x' : '0x' + maxFeePerGas.toString(16),
    gasLimit === 0n ? '0x' : '0x' + gasLimit.toString(16),
    to === '0x' ? '0x' : to.toLowerCase(),
    value === 0n ? '0x' : '0x' + value.toString(16),
    data === '0x' ? '0x' : data,
    accessList
  ];

  const unsignedRLP = encodeRLP(rawFields);
  const txType = Buffer.from([0x02]);
  const unsignedTx = Buffer.concat([txType, unsignedRLP]);
  
  // Hash to sign: keccak256(0x02 || rlp([...]))
  const digestHex = keccak256(unsignedTx);
  const { r, s, yParity } = account.signDigest(digestHex);

  const signedFields = [
    ...rawFields,
    yParity === 0 ? '0x' : '0x01',
    r,
    s
  ];

  const signedRLP = encodeRLP(signedFields);
  const rawTx = '0x' + Buffer.concat([txType, signedRLP]).toString('hex');
  const txHash = keccak256(Buffer.concat([txType, signedRLP]));

  return {
    rawTx,
    txHash,
    yParity,
    r,
    s
  };
}
