// Register a demo employee on the deployed GajiRahasia contract.
// BSC Testnet (Chapel, chainId 97) ONLY. Testnet funds only, no real money.
// The demo employee is a fresh testnet-only wallet generated locally; its
// private key stays in ../../employee-testnet-wallet.json (chmod 600) and
// is never printed. Idempotent: if already registered, no tx is sent.
// Usage: node --use-env-proxy scripts/register-employee-bsc-testnet.mjs
import { readFileSync, writeFileSync, existsSync, chmodSync } from "node:fs";
import { createPublicClient, createWalletClient, http, formatEther, parseGwei } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { bscTestnet } from "viem/chains";

const rpc = process.env.BSC_TESTNET_RPC || "https://bsc-testnet.drpc.org";
const MAX_GAS_PRICE = parseGwei("5");
const MAX_COST_WEI = 10_000_000_000_000_000n; // 0.01 tBNB hard cap

const deployment = JSON.parse(readFileSync(new URL("../deployment-bsc-testnet.json", import.meta.url), "utf8"));
const contractAddress = deployment.contractAddress;

const wallet = JSON.parse(readFileSync(new URL("../../testnet-wallet.json", import.meta.url), "utf8"));
const employer = privateKeyToAccount(wallet.privateKey);
if (employer.address.toLowerCase() !== wallet.address.toLowerCase()) {
  console.error("Employer wallet address mismatch; aborting.");
  process.exit(2);
}

// Demo employee wallet (testnet-only), created once and reused.
const employeeWalletUrl = new URL("../../employee-testnet-wallet.json", import.meta.url);
let employeeAddress;
if (existsSync(employeeWalletUrl)) {
  employeeAddress = JSON.parse(readFileSync(employeeWalletUrl, "utf8")).address;
} else {
  const pk = generatePrivateKey();
  const acct = privateKeyToAccount(pk);
  writeFileSync(
    employeeWalletUrl,
    JSON.stringify(
      { address: acct.address, privateKey: pk, note: "TESTNET ONLY demo employee - never fund with real assets" },
      null,
      2,
    ) + "\n",
    { mode: 0o600 },
  );
  chmodSync(employeeWalletUrl, 0o600);
  employeeAddress = acct.address;
}
console.log(`contract=${contractAddress} employer=${employer.address} employee=${employeeAddress}`);

const artifact = JSON.parse(
  readFileSync(new URL("../artifacts/contracts/GajiRahasia.sol/GajiRahasia.json", import.meta.url), "utf8"),
);
const transport = http(rpc, { retryCount: 6, retryDelay: 3000, timeout: 30_000 });
const publicClient = createPublicClient({ chain: bscTestnet, transport });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function withRetry(label, fn) {
  let last;
  for (let i = 0; i < 6; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      console.log(`retry ${label} ${i + 1}: ${e.shortMessage || e.message}`);
      await sleep(4000);
    }
  }
  throw last;
}

const chainId = await withRetry("chainId", () => publicClient.getChainId());
if (chainId !== 97) {
  console.error(`Unexpected chainId ${chainId}; aborting (testnet 97 only).`);
  process.exit(2);
}
await sleep(1500);
const already = await withRetry("isEmployee", () =>
  publicClient.readContract({
    address: contractAddress,
    abi: artifact.abi,
    functionName: "isEmployee",
    args: [employeeAddress],
  }),
);
console.log(`isEmployee(before)=${already}`);

let record = { contractAddress, employee: employeeAddress, chainId: 97 };
if (!already) {
  await sleep(1500);
  const gasPrice = await withRetry("gasPrice", () => publicClient.getGasPrice());
  if (gasPrice > MAX_GAS_PRICE) {
    console.error("Gas price above cap; aborting.");
    process.exit(2);
  }
  await sleep(1500);
  const gas = await withRetry("estimateGas", () =>
    publicClient.estimateContractGas({
      address: contractAddress,
      abi: artifact.abi,
      functionName: "registerEmployee",
      args: [employeeAddress],
      account: employer.address,
    }),
  );
  const maxCost = gas * gasPrice;
  console.log(`estimatedGas=${gas} gasPriceGwei=${Number(gasPrice) / 1e9} maxCostTBNB=${formatEther(maxCost)}`);
  if (maxCost > MAX_COST_WEI) {
    console.error("Estimated cost above cap; aborting.");
    process.exit(2);
  }
  await sleep(1500);
  const nonce = await withRetry("nonce", () =>
    publicClient.getTransactionCount({ address: employer.address, blockTag: "latest" }),
  );
  console.log(`nonce=${nonce}`);
  const walletClient = createWalletClient({ account: employer, chain: bscTestnet, transport });
  const hash = await walletClient.writeContract({
    address: contractAddress,
    abi: artifact.abi,
    functionName: "registerEmployee",
    args: [employeeAddress],
    gas: (gas * 120n) / 100n,
    gasPrice,
    nonce,
  });
  console.log(`registerTx=${hash}`);
  record = { ...record, registerTx: hash, status: "broadcast" };
  writeFileSync(new URL("../onchain-test-bsc-testnet.json", import.meta.url), JSON.stringify(record, null, 2) + "\n");
  const receipt = await withRetry("receipt", () =>
    publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 }),
  );
  record = {
    ...record,
    status: receipt.status,
    blockNumber: receipt.blockNumber.toString(),
    gasUsed: receipt.gasUsed.toString(),
    costTBNB: formatEther(receipt.gasUsed * receipt.effectiveGasPrice),
  };
  console.log(JSON.stringify(record, null, 2));
  if (receipt.status !== "success") process.exit(1);
}

// Read-back verification.
await sleep(1500);
const isEmp = await withRetry("isEmployee-after", () =>
  publicClient.readContract({
    address: contractAddress,
    abi: artifact.abi,
    functionName: "isEmployee",
    args: [employeeAddress],
  }),
);
await sleep(1500);
const count = await withRetry("employeeCount", () =>
  publicClient.readContract({ address: contractAddress, abi: artifact.abi, functionName: "employeeCount" }),
);
console.log(`isEmployee(after)=${isEmp} employeeCount=${count}`);
if (!isEmp) process.exit(1);
record = { ...record, isEmployee: isEmp, employeeCount: count.toString(), verifiedAt: new Date().toISOString() };
writeFileSync(new URL("../onchain-test-bsc-testnet.json", import.meta.url), JSON.stringify(record, null, 2) + "\n");
console.log("Wrote onchain-test-bsc-testnet.json");
