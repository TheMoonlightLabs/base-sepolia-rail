import { keccak256, formatEIP1559Tx, toChecksumAddress } from './evm_signer.mjs';
import { execFileSync } from 'node:child_process';

const RPC_URL = 'https://sepolia.base.org';
const FALLBACK_RPC_URL = 'https://base-sepolia-rpc.publicnode.com';

export class BaseSepoliaClient {
  constructor(account, rpcUrl = RPC_URL) {
    this.account = account;
    this.rpcUrl = rpcUrl;
    this.chainId = 84532n;
  }

  async rpcCall(method, params = []) {
    const payload = JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method,
      params
    });

    let rawOutput;
    try {
      rawOutput = execFileSync('curl', [
        '-sS',
        '-m', '15',
        '-X', 'POST',
        this.rpcUrl,
        '-H', 'Content-Type: application/json',
        '-d', payload
      ], { encoding: 'utf8' });
    } catch (err) {
      // try fallback RPC
      rawOutput = execFileSync('curl', [
        '-sS',
        '-m', '15',
        '-X', 'POST',
        FALLBACK_RPC_URL,
        '-H', 'Content-Type: application/json',
        '-d', payload
      ], { encoding: 'utf8' });
    }

    const data = JSON.parse(rawOutput);
    if (data.error) {
      throw new Error(`RPC Error [${method}]: ${JSON.stringify(data.error)}`);
    }
    return data.result;
  }

  async getChainId() {
    const hex = await this.rpcCall('eth_chainId');
    return BigInt(hex);
  }

  async getBalance(address = this.account?.address) {
    if (!address) throw new Error('No address provided');
    const hex = await this.rpcCall('eth_getBalance', [address, 'latest']);
    return BigInt(hex);
  }

  async getTransactionCount(address = this.account?.address) {
    if (!address) throw new Error('No address provided');
    const hex = await this.rpcCall('eth_getTransactionCount', [address, 'pending']);
    return BigInt(hex);
  }

  async getGasPrice() {
    const hex = await this.rpcCall('eth_gasPrice');
    return BigInt(hex);
  }

  async estimateGas(tx) {
    const callObj = {
      from: this.account?.address,
      to: tx.to,
      value: tx.value ? '0x' + BigInt(tx.value).toString(16) : '0x0',
      data: tx.data || '0x'
    };
    const hex = await this.rpcCall('eth_estimateGas', [callObj]);
    return BigInt(hex);
  }

  async sendTransaction({ to, value = 0n, data = '0x', gasLimit }) {
    if (!this.account) throw new Error('No account configured for signing');

    const [nonce, chainId, gasPrice] = await Promise.all([
      this.getTransactionCount(this.account.address),
      this.getChainId(),
      this.getGasPrice()
    ]);

    // Priority fee on Base Sepolia is usually ~0.001 - 1 gwei
    const maxPriorityFeePerGas = 1000000000n; // 1 gwei
    const maxFeePerGas = gasPrice * 12n / 10n + maxPriorityFeePerGas;

    let finalGasLimit = gasLimit;
    if (!finalGasLimit) {
      try {
        finalGasLimit = await this.estimateGas({ to, value, data });
        // buffer by 20%
        finalGasLimit = finalGasLimit * 12n / 10n;
      } catch (e) {
        finalGasLimit = 21000n; // standard transfer fallback
      }
    }

    const formatted = formatEIP1559Tx({
      chainId,
      nonce,
      maxPriorityFeePerGas,
      maxFeePerGas,
      gasLimit: finalGasLimit,
      to,
      value: BigInt(value),
      data
    }, this.account);

    const txHash = await this.rpcCall('eth_sendRawTransaction', [formatted.rawTx]);
    return {
      txHash,
      nonce,
      rawTx: formatted.rawTx
    };
  }

  async waitForReceipt(txHash, maxWaitMs = 60000, pollIntervalMs = 2000) {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
      const receipt = await this.rpcCall('eth_getTransactionReceipt', [txHash]);
      if (receipt) {
        return receipt;
      }
      await new Promise(r => setTimeout(r, pollIntervalMs));
    }
    throw new Error(`Timeout waiting for receipt on tx: ${txHash}`);
  }
}
