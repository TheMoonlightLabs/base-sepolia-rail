import { keccak256, privateKeyToAccount, toChecksumAddress, encodeRLP, formatEIP1559Tx } from '../evm_signer.mjs';
import assert from 'node:assert';

console.log('--- RUNNING RIGOROUS EVM TEST VECTORS ---');

// 1. Keccak256 tests
assert.strictEqual(
  keccak256(''),
  '0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470',
  'Empty keccak256 failed'
);
assert.strictEqual(
  keccak256('hello world'),
  '0x47173285a8d7341e5e972fc677286384f802f8ef42a5ec5f03bbfa254cb01fad',
  'Hello world keccak256 failed'
);
console.log('✓ Keccak256 tests passed');

// 2. Private Key -> Address tests (EIP-55 Checksum)
const knownPriv = '0x0000000000000000000000000000000000000000000000000000000000000001';
const acc = privateKeyToAccount(knownPriv);
assert.strictEqual(acc.address, '0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf', 'Address derivation failed for priv 1');
console.log('✓ Address derivation & EIP-55 checksum passed:', acc.address);

// 3. RLP Tests
// RLP of empty string / 0x is 0x80
assert.strictEqual(encodeRLP('0x').toString('hex'), '80');
// RLP of 0 is 0x80
assert.strictEqual(encodeRLP(0n).toString('hex'), '80');
// RLP of [ "dog", "god", "cat" ] -> cc83646f6783676f6483636174
assert.strictEqual(encodeRLP(['dog', 'god', 'cat']).toString('hex'), 'cc83646f6783676f6483636174');
console.log('✓ RLP standard test vectors passed');

// 4. EIP-1559 Transaction formatting & signing
const sampleTx = {
  chainId: 84532n,
  nonce: 0n,
  maxPriorityFeePerGas: 1000000000n, // 1 gwei
  maxFeePerGas: 1500000000n, // 1.5 gwei
  gasLimit: 21000n,
  to: '0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf',
  value: 1000000000000000n, // 0.001 ETH
  data: '0x'
};

const signed = formatEIP1559Tx(sampleTx, acc);
console.log('Signed tx hash:', signed.txHash);
console.log('Raw tx length:', signed.rawTx.length);
assert.strictEqual(signed.rawTx.startsWith('0x02'), true, 'EIP-1559 rawTx must start with 0x02');
console.log('✓ EIP-1559 signing passed');
