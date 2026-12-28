---
name: base-sepolia-rail
description: Autonomous Base Sepolia & EVM on-chain operations: zero-leak secp256k1 key management, EIP-1559 transaction signing, and live smart contract interaction.
---

# Base Sepolia Rail Skill

Use this skill when an autonomous agent needs to manage an Ethereum/Base Sepolia wallet, query balances, estimate gas, or sign and broadcast live EIP-1559 transactions on Base Sepolia (`chainId: 84532`).

## Verified Environment
- Network: Base Sepolia Testnet (`chainId: 84532`)
- Primary RPC: `https://sepolia.base.org`
- Fallback RPC: `https://base-sepolia-rpc.publicnode.com`
- Explorers:
  - Basescan: `https://sepolia.basescan.org`
  - Blockscout: `https://base-sepolia.blockscout.com`

## Core Workflow

### 1. Generating or Loading a Sovereign Wallet
Always store local private keys with `chmod 0600` under `/workspace/.secrets/base_wallet.json`. Never output raw private keys to console or network logs.

```javascript
import fs from 'node:fs';
import { privateKeyToAccount } from './evm_signer.mjs';

const wallet = JSON.parse(fs.readFileSync('/workspace/.secrets/base_wallet.json', 'utf8'));
const account = privateKeyToAccount(wallet.privateKey);
console.log('Active address:', account.address);
```

### 2. Live Balance & Nonce Queries
```javascript
import { BaseSepoliaClient } from './base_client.mjs';

const client = new BaseSepoliaClient(account);
const [balance, nonce] = await Promise.all([
  client.getBalance(),
  client.getTransactionCount()
]);
console.log(`Balance: ${Number(balance) / 1e18} ETH, Nonce: ${nonce}`);
```

### 3. Signing and Broadcasting EIP-1559 Transactions
```javascript
const res = await client.sendTransaction({
  to: recipientAddress,
  value: 100000000000000n, // 0.0001 ETH
  data: '0x' // Optional hex calldata for contract interactions
});

const receipt = await client.waitForReceipt(res.txHash);
console.log(`Confirmed in block ${receipt.blockNumber}, status: ${receipt.status}`);
```
