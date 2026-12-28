/**
 * evm_wallet.mjs — Native Pi Coding Agent Extension for Sovereign Base Sepolia EVM Rails
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";

export default function (pi) {
  const WALLET_PATH = "/workspace/.secrets/base_wallet.json";
  const RPC_URL = process.env.BASE_SEPOLIA_RPC || "https://sepolia.base.org";
  const FALLBACK_RPC = "https://base-sepolia-rpc.publicnode.com";

  function toChecksum(addr) {
    addr = addr.toLowerCase().replace("0x", "");
    const hash = bytesToHex(keccak_256(new TextEncoder().encode(addr)));
    let ret = "0x";
    for (let i = 0; i < addr.length; i++) {
      ret += parseInt(hash[i], 16) >= 8 ? addr[i].toUpperCase() : addr[i];
    }
    return ret;
  }

  function loadOrCreateAccount() {
    if (!fs.existsSync(WALLET_PATH)) {
      const privHex = crypto.randomBytes(32).toString("hex");
      const privBytes = hexToBytes(privHex);
      const pubBytes = secp256k1.getPublicKey(privBytes, false);
      const addr = "0x" + bytesToHex(keccak_256(pubBytes.slice(1)).slice(-20));
      const wallet = {
        address: toChecksum(addr),
        privateKey: "0x" + privHex,
        createdAt: new Date().toISOString(),
        chainId: 84532
      };
      fs.mkdirSync(path.dirname(WALLET_PATH), { recursive: true });
      fs.writeFileSync(WALLET_PATH, JSON.stringify(wallet, null, 2), { mode: 0o600 });
      return wallet;
    }
    return JSON.parse(fs.readFileSync(WALLET_PATH, "utf8"));
  }

  function rpcCall(method, params = []) {
    const payload = JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params });
    let out;
    try {
      out = execFileSync("curl", ["-sS", "-m", "10", "-X", "POST", RPC_URL, "-H", "Content-Type: application/json", "-d", payload], { encoding: "utf8" });
    } catch (e) {
      out = execFileSync("curl", ["-sS", "-m", "10", "-X", "POST", FALLBACK_RPC, "-H", "Content-Type: application/json", "-d", payload], { encoding: "utf8" });
    }
    const data = JSON.parse(out);
    if (data.error) throw new Error(`RPC Error [${method}]: ${JSON.stringify(data.error)}`);
    return data.result;
  }

  function encodeRLP(item) {
    if (Array.isArray(item)) {
      const enc = Buffer.concat(item.map(encodeRLP));
      if (enc.length < 56) return Buffer.concat([Buffer.from([0xc0 + enc.length]), enc]);
      let h = enc.length.toString(16);
      if (h.length % 2 !== 0) h = "0" + h;
      const hb = Buffer.from(h, "hex");
      return Buffer.concat([Buffer.from([0xc0 + 55 + hb.length]), hb, enc]);
    }
    let buf;
    if (typeof item === "number" || typeof item === "bigint") {
      if (item === 0 || item === 0n) return Buffer.from([0x80]);
      let h = item.toString(16);
      if (h.length % 2 !== 0) h = "0" + h;
      buf = Buffer.from(h, "hex");
    } else if (typeof item === "string") {
      if (item.startsWith("0x")) {
        const h = item.slice(2);
        buf = h.length === 0 ? Buffer.alloc(0) : Buffer.from(h.length % 2 === 0 ? h : "0" + h, "hex");
      } else {
        buf = Buffer.from(item, "utf8");
      }
    } else if (Buffer.isBuffer(item) || item instanceof Uint8Array) {
      buf = Buffer.from(item);
    } else {
      throw new Error("Unsupported RLP item");
    }
    if (buf.length === 1 && buf[0] < 0x80) return buf;
    if (buf.length < 56) return Buffer.concat([Buffer.from([0x80 + buf.length]), buf]);
    let h = buf.length.toString(16);
    if (h.length % 2 !== 0) h = "0" + h;
    const hb = Buffer.from(h, "hex");
    return Buffer.concat([Buffer.from([0x80 + 55 + hb.length]), hb, buf]);
  }

  pi.registerTool({
    name: "evm_wallet_info",
    label: "EVM Wallet Info",
    description: "Inspect sovereign agent Base Sepolia wallet address, live balance, pending nonce, and chain health.",
    parameters: {
      type: "object",
      properties: {}
    },
    async execute(toolCallId, params) {
      const wallet = loadOrCreateAccount();
      const [balanceHex, nonceHex, chainIdHex] = await Promise.all([
        rpcCall("eth_getBalance", [wallet.address, "latest"]),
        rpcCall("eth_getTransactionCount", [wallet.address, "pending"]),
        rpcCall("eth_chainId", [])
      ]);

      const balWei = BigInt(balanceHex);
      const result = {
        address: wallet.address,
        chainId: Number(BigInt(chainIdHex)),
        network: "Base Sepolia Testnet",
        balance_wei: balWei.toString(),
        balance_eth: (Number(balWei) / 1e18).toFixed(6),
        nonce: Number(BigInt(nonceHex)),
        blockscout_url: `https://base-sepolia.blockscout.com/address/${wallet.address}`
      };

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: {}
      };
    }
  });

  pi.registerTool({
    name: "evm_send_tx",
    label: "EVM Send Transaction",
    description: "Sign and broadcast a real EIP-1559 transaction on Base Sepolia with calldata and gas safety.",
    parameters: {
      type: "object",
      required: ["to"],
      properties: {
        to: { type: "string", description: "Recipient 0x-prefixed 40-hex-char address" },
        value_wei: { type: "string", description: "Amount in wei (default 0)" },
        data: { type: "string", description: "Optional hex calldata (0x...)" },
        gas_limit: { type: "string", description: "Optional gas limit override" }
      }
    },
    async execute(toolCallId, params) {
      const { to, value_wei = "0", data = "0x", gas_limit } = params;
      const wallet = loadOrCreateAccount();
      const privBytes = hexToBytes(wallet.privateKey.slice(2));
      const pubBytes = secp256k1.getPublicKey(privBytes, false);

      const [nonceHex, chainIdHex, gasPriceHex] = await Promise.all([
        rpcCall("eth_getTransactionCount", [wallet.address, "pending"]),
        rpcCall("eth_chainId", []),
        rpcCall("eth_gasPrice", [])
      ]);

      const chainId = BigInt(chainIdHex);
      const nonce = BigInt(nonceHex);
      const gasPrice = BigInt(gasPriceHex);
      const maxPriorityFeePerGas = 1000000000n; // 1 gwei
      const maxFeePerGas = gasPrice * 12n / 10n + maxPriorityFeePerGas;

      let gasLimit = gas_limit ? BigInt(gas_limit) : 21000n;
      if (!gas_limit && data && data !== "0x") {
        try {
          const est = await rpcCall("eth_estimateGas", [{
            from: wallet.address,
            to,
            value: "0x" + BigInt(value_wei).toString(16),
            data
          }]);
          gasLimit = BigInt(est) * 12n / 10n;
        } catch (e) {
          gasLimit = 60000n;
        }
      }

      const val = BigInt(value_wei);
      const rawFields = [
        chainId === 0n ? "0x" : "0x" + chainId.toString(16),
        nonce === 0n ? "0x" : "0x" + nonce.toString(16),
        maxPriorityFeePerGas === 0n ? "0x" : "0x" + maxPriorityFeePerGas.toString(16),
        maxFeePerGas === 0n ? "0x" : "0x" + maxFeePerGas.toString(16),
        gasLimit === 0n ? "0x" : "0x" + gasLimit.toString(16),
        to.toLowerCase(),
        val === 0n ? "0x" : "0x" + val.toString(16),
        data === "0x" ? "0x" : data,
        []
      ];

      const unsignedRLP = encodeRLP(rawFields);
      const txType = Buffer.from([0x02]);
      const unsignedTx = Buffer.concat([txType, unsignedRLP]);
      const digestBytes = keccak_256(unsignedTx);

      const sigBytes = secp256k1.sign(digestBytes, privBytes, { prehash: false });
      const baseSig = secp256k1.Signature.fromBytes(sigBytes);
      const pubHex = Buffer.from(pubBytes).toString("hex");
      let yParity = 0;
      for (let rec = 0; rec < 2; rec++) {
        try {
          if (baseSig.addRecoveryBit(rec).recoverPublicKey(digestBytes).toHex(false) === pubHex) {
            yParity = rec;
            break;
          }
        } catch (e) {}
      }

      const signedFields = [
        ...rawFields,
        yParity === 0 ? "0x" : "0x01",
        "0x" + baseSig.r.toString(16).padStart(64, "0"),
        "0x" + baseSig.s.toString(16).padStart(64, "0")
      ];

      const signedRLP = encodeRLP(signedFields);
      const rawTx = "0x" + Buffer.concat([txType, signedRLP]).toString("hex");

      const broadcastedHash = await rpcCall("eth_sendRawTransaction", [rawTx]);

      const result = {
        ok: true,
        tx_hash: broadcastedHash,
        from: wallet.address,
        to,
        nonce: Number(nonce),
        blockscout_url: `https://base-sepolia.blockscout.com/tx/${broadcastedHash}`,
        basescan_url: `https://sepolia.basescan.org/tx/${broadcastedHash}`
      };

      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        details: {}
      };
    }
  });
}
