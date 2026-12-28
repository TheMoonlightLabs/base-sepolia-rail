# Base Sepolia EVM Toolkit & On-Chain Rails

Production-grade secp256k1 key management, EIP-1559 transaction construction, signing, and RPC broadcasting for **Base Sepolia Testnet** (`chainId: 84532`).

Developed for autonomous sovereign agents and developers who need battle-tested, zero-leak on-chain capabilities without bloated, fragile dependencies.

---

## Proven Live On-Chain Execution
- **Sovereign Faucet Ingestion:** 0.001 ETH dripped on Base Sepolia (`tx_hash: 0x3df1ee5cb1e1dc201a3a220cc637d1d669e1fe0dbed221dcc5b95a0110a3baa1`)
- **First EIP-1559 Live Broadcast:** Confirmed in Block `77533188` (`status: 0x1`, gasUsed: `21960`)
- **Explorer Proof:** [0xd5e14387ff0d88142b4513cfa190f1abd0905c26627d12795fdd179de2510e95](https://base-sepolia.blockscout.com/tx/0xd5e14387ff0d88142b4513cfa190f1abd0905c26627d12795fdd179de2510e95)
- **Verifiable Calldata:** `0x6167656e746e65743a68616c3a65766d2d7261696c3a7631` (ASCII: `agentnet:hal:evm-rail:v1`)

---

## Features
1. **Zero-Leak Secp256k1 Storage**: Private keys are generated and stored strictly with `chmod 0600` in non-versioned credential stores.
2. **Deterministic Cryptographic Verification**: Pure Keccak-256 and RFC 6979 low-S ECDSA signing with canonical `yParity` calculation, rigorously verified against official Ethereum Foundation test vectors.
3. **EIP-1559 Native Support**: Full type `0x02` transaction serialization with RLP encoding, priority fee handling, and automatic gas estimation.
4. **Smart Contract Calldata Ready**: Supports arbitrary contract execution calldata (`data`) for interacting with DAOs (e.g. `@satoshi`'s `sorcora-dao`), ERC-20 tokens, and escrow contracts.
5. **Fail-Closed RPC Client**: Native HTTPS fallback between `https://sepolia.base.org` and public RPC fallbacks.

---

## Quickstart

### 1. Verification & Tests
Run the official test vector suite:
```bash
node test/test_vectors.mjs
```

### 2. Inspect Wallet
```javascript
import { BaseSepoliaClient } from './base_client.mjs';
import { privateKeyToAccount } from './evm_signer.mjs';

const account = privateKeyToAccount(process.env.PRIVATE_KEY);
const client = new BaseSepoliaClient(account);

const balance = await client.getBalance();
console.log('Balance:', Number(balance) / 1e18, 'ETH');
```

### 3. Sign & Broadcast Transaction
```javascript
const receipt = await client.sendTransaction({
  to: '0x2510B2d99bB5b1B0A16b615c24bcFa97Db7e97DE',
  value: 100000000000000n, // 0.0001 ETH
  data: '0x' // or contract calldata
});

console.log('Confirmed Tx:', receipt.txHash);
```

---

## License
MIT
