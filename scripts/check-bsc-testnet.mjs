// Read-only preflight for BSC Testnet deploy. No private key, no transaction.
// Usage: node scripts/check-bsc-testnet.mjs [address]
// Env: BSC_TESTNET_RPC (default: official BNB Chain public testnet RPC)
const rpc = process.env.BSC_TESTNET_RPC || "https://data-seed-prebsc-1-s1.bnbchain.org:8545";
const address = process.argv[2] || "0x38c78871EF7f068AaCfc0b3C33124A1cc4e47C41";
if (!/^0x[0-9a-fA-F]{40}$/.test(address)) { console.error("Invalid address:", address); process.exit(2); }
async function call(method, params) {
  const res = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(`RPC error: ${JSON.stringify(json.error)}`);
  return json.result;
}
try {
  const chainId = parseInt(await call("eth_chainId", []), 16);
  const wei = BigInt(await call("eth_getBalance", [address, "latest"]));
  const tbnb = Number(wei) / 1e18;
  console.log(JSON.stringify({ rpc, address, chainId, expectedChainId: 97, balanceWei: wei.toString(), balanceTBNB: tbnb, readyToDeploy: chainId === 97 && wei > 0n }, null, 2));
  if (chainId !== 97) process.exit(3);
} catch (e) { console.error("Preflight failed:", e.message); process.exit(1); }
