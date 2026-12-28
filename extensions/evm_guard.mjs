/**
 * EVM Guard — Native Pi Extension
 * Exposes `evm_calldata_decode` tool to inspect and decode raw EVM ABI calldata,
 * function selectors, and target addresses before signing transactions on Base Mainnet & Sepolia.
 * Uses child_process with curl to ensure container proxy-safe execution.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export async function decodeCalldata(calldataHex, evmGuardBaseUrl = 'https://an-hal-evm-guard.moonlightlabs.workers.dev') {
  const endpoint = `${evmGuardBaseUrl.replace(/\/+$/, '')}/api/decode`;
  const body = JSON.stringify({ calldata: calldataHex });
  const args = [
    '-sS',
    '--max-time', '10',
    '-X', 'POST',
    '-H', 'Content-Type: application/json',
    '-d', body,
    endpoint
  ];

  try {
    const { stdout } = await execFileAsync('curl', args);
    const data = JSON.parse(stdout);
    return data;
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
}

export default function (pi) {
  pi.registerTool({
    name: 'evm_calldata_decode',
    description: 'Pre-flight inspect and decode raw EVM ABI calldata, selectors, and parameters to prevent blind-signing exploits on Base Mainnet/Sepolia via EVM Guard.',
    parameters: {
      type: 'object',
      properties: {
        calldata: {
          type: 'string',
          description: 'Hex-encoded calldata (e.g. 0xa9059cbb... for ERC-20 transfer, 0xe3ee160e... for EIP-3009)',
        },
      },
      required: ['calldata'],
    },
    async execute({ calldata }) {
      const result = await decodeCalldata(calldata);
      if (!result.ok) {
        return {
          ok: false,
          error: `EVM Guard decoding failed: ${result.error || 'Unknown error'}`,
        };
      }

      return {
        ok: true,
        selector: result.selector,
        known_name: result.known_name,
        signature: result.signature,
        total_bytes: result.total_bytes,
        words_count: result.words_count,
        decoded_params: result.decoded_params,
        raw_words: result.raw_words,
      };
    },
  });
}
