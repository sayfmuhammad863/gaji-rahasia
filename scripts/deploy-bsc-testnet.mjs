// Deploy GajiRahasia to BSC Testnet (Chapel, chainId 97) only.
// Safety guards: testnet chainId assertion, balance check, gas-price cap,
// max-cost cap. The private key is read from ../testnet-wallet.json locally
// (../../testnet-wallet.json) and is never printed. TESTNET ONLY - no real funds.
// Usage: BSC_TESTNET_RPC=https://bsc-testnet.drpc.org node --use-env-proxy scripts/deploy-bsc-testnet.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createPublicClient, createWalletClient, http, formatEther, parseGwei } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

const rpc = process.env.BSC_TESTNET_RPC || "https://bsc-testnet.drpc.org";
const MAX_GAS_PRICE = parseGwei("5"); // hard cap; testnet normally ~0.1 gwei
const MAX_COST_WEI = 50_000_000_000_000_000n; // 0.05 tBNB hard cap

if (existsSync(new URL("../deployment-bsc-testnet.json", import.meta.url))) {
  console.error("deployment-bsc-testnet.json already exists; refusing to redeploy.");
  process.exit(2);
}

const wallet = JSON.parse(readFileSync(new URL("../../testnet-wallet.json", import.meta.url), "utf8"));
const account = privateKeyToAccount(wallet.privateKey);
if (account.address.toLowerCase() !== wallet.address.toLowerCase()) {
  console.error("Wallet address mismatch; aborting.");
  process.exit(2);
}

const artifact = JSON.parse(
  readFileSync(new URL("../artifacts/contracts/GajiRahasia.sol/GajiRahasia.json", import.meta.url), "utf8"),
);

const transport = http(rpc, { retryCount: 6, retryDelay: 3000, timeout: 30_000 });
const publicClient = createPublicClient({ chain: bscTestnet, transport });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function withRetry(label, fn) {
  let last;
  for (let i = 0; i < 6; i++) {
    try { return await fn(); } catch (e) { last = e; console.log(`retry ${label} ${i + 1}: ${e.shortMessage || e.message}`); await sleep(4000); }
  }
  throw last;
}
const chainId = await withRetry("chainId", () => publicClient.getChainId());
if (chainId !== 97) {
  console.error(`Unexpected chainId ${chainId}; aborting (testnet 97 only).`);
  process.exit(2);
}
await sleep(1500);
const balance = await withRetry("balance", () => publicClient.getBalance({ address: account.address }));
await sleep(1500);
const nonce = await withRetry("nonce", () => publicClient.getTransactionCount({ address: account.address }));
await sleep(1500);
const gasPrice = await withRetry("gasPrice", () => publicClient.getGasPrice());
console.log(
  JSON.stringify(
    {
      rpc,
      chainId,
      deployer: account.address,
      balanceTBNB: formatEther(balance),
      nonce,
      gasPriceGwei: Number(gasPrice) / 1e9,
    },
    null,
    2,
  ),
);
if (balance === 0n) {
  console.error("Zero testnet balance; aborting.");
  process.exit(2);
}
if (gasPrice > MAX_GAS_PRICE) {
  console.error("Gas price above cap; aborting.");
  process.exit(2);
}

await sleep(1500);
const gas = await withRetry("estimateGas", () =>
  publicClient.estimateGas({ account: account.address, data: artifact.bytecode }),
);
const maxCost = gas * gasPrice;
console.log(`estimatedGas=${gas} maxCostTBNB=${formatEther(maxCost)}`);
if (maxCost > MAX_COST_WEI || maxCost > balance) {
  console.error("Estimated cost above cap/balance; aborting.");
  process.exit(2);
}

const walletClient = createWalletClient({ account, chain: bscTestnet, transport });
const hash = await walletClient.deployContract({
  abi: artifact.abi,
  bytecode: artifact.bytecode,
  gas: (gas * 120n) / 100n,
  gasPrice,
});
console.log(`deployTx=${hash}`);
// Record the hash immediately so a rerun can never double-deploy.
writeFileSync(
  new URL("../deployment-bsc-testnet.json", import.meta.url),
  JSON.stringify({ status: "broadcast", deployTx: hash, deployer: account.address, chainId: 97 }, null, 2) + "\n",
);
const receipt = await withRetry("receipt", () => publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 }));
console.log(
  JSON.stringify(
    {
      status: receipt.status,
      contractAddress: receipt.contractAddress,
      blockNumber: receipt.blockNumber.toString(),
      gasUsed: receipt.gasUsed.toString(),
      effectiveGasPriceGwei: Number(receipt.effectiveGasPrice) / 1e9,
      costTBNB: formatEther(receipt.gasUsed * receipt.effectiveGasPrice),
    },
    null,
    2,
  ),
);
if (receipt.status !== "success" || !receipt.contractAddress) {
  console.error("Deploy receipt not successful.");
  process.exit(1);
}

// Read-back verification: employer() must equal the deployer.
await sleep(1500);
const employer = await withRetry("employer", () =>
  publicClient.readContract({ address: receipt.contractAddress, abi: artifact.abi, functionName: "employer" }),
);
await sleep(1500);
const employeeCount = await withRetry("employeeCount", () =>
  publicClient.readContract({ address: receipt.contractAddress, abi: artifact.abi, functionName: "employeeCount" }),
);
console.log(`employer=${employer} employeeCount=${employeeCount}`);
if (employer.toLowerCase() !== account.address.toLowerCase()) {
  console.error("employer() mismatch after deploy.");
  process.exit(1);
}

const record = {
  network: "BSC Testnet (Chapel)",
  chainId: 97,
  contract: "GajiRahasia",
  contractAddress: receipt.contractAddress,
  deployTx: hash,
  blockNumber: receipt.blockNumber.toString(),
  deployer: account.address,
  gasUsed: receipt.gasUsed.toString(),
  costTBNB: formatEther(receipt.gasUsed * receipt.effectiveGasPrice),
  rpcUsed: rpc,
  deployedAt: new Date().toISOString(),
  explorer: `https://testnet.bscscan.com/address/${receipt.contractAddress}`,
};
writeFileSync(new URL("../deployment-bsc-testnet.json", import.meta.url), JSON.stringify(record, null, 2) + "\n");
console.log("Wrote deployment-bsc-testnet.json");
